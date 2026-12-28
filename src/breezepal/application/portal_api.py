"""HTTP adapters for M03 planning. Runtime execution is deliberately not invoked."""
import json
from datetime import date, datetime
from typing import Literal
from urllib.parse import quote
from fastapi import APIRouter, Request
from fastapi.responses import Response
from starlette.concurrency import run_in_threadpool
from starlette.datastructures import UploadFile
from pydantic import BaseModel, Field, ValidationError
from breezepal.identity.service import IdentityError
from breezepal.portal.service import MAX_FILE
from breezepal.application.knowledge_sources import PathSelection, pick_local_path


SummaryPeriod = Literal['day', 'week', 'month', 'quarter', 'half', 'year']


class WorkSummary(BaseModel):
    text: str = Field(min_length=1, max_length=100000)
    generatedAt: datetime


def portal_router(service, require):
    router = APIRouter(prefix='/api/v1')

    def call(operation):
        try:
            return operation()
        except ValidationError:
            raise IdentityError('配置字段不完整或格式不正确，请检查必填项与标识。', 422) from None
        except OSError:
            raise IdentityError('配置文件访问失败，请检查目录权限和磁盘空间。保存结果待核实，请恢复后刷新确认。', 503) from None

    async def body(request):
        try:
            data = await request.json()
        except (ValueError, UnicodeError):
            raise IdentityError('请求内容不是有效配置。', 422) from None
        if not isinstance(data, dict):
            raise IdentityError('配置必须为对象。', 422)
        return data

    async def task_form(request):
        async with request.form(max_files=5, max_fields=20, max_part_size=3_000_000) as form:
            fields = {}
            files = []
            for key, value in form.multi_items():
                if isinstance(value, UploadFile):
                    if key != 'attachments':
                        raise IdentityError('附件字段不正确。', 422)
                    content = await value.read(MAX_FILE + 1)
                    files.append((value.filename, content))
                else:
                    if key in fields:
                        raise IdentityError('表单字段重复。', 422)
                    fields[key] = value
            return fields, files

    @router.get('/workbench')
    def workbench(request: Request):
        user = require(request, 'workbench.read')['user']['id']
        return call(lambda: service.runs.project_board(user, service.board(user)))

    @router.get('/workbench/summaries/{period}/{start}')
    def read_summary(request: Request, period: SummaryPeriod, start: date):
        actor = require(request, 'workbench.read')
        return call(lambda: service.work_summary(actor['user']['id'], actor['role'], period, start.isoformat()))

    @router.put('/workbench/summaries/{period}/{start}')
    def save_summary(request: Request, period: SummaryPeriod, start: date, summary: WorkSummary):
        actor = require(request, 'workbench.read')
        if not summary.text.strip():
            raise IdentityError('小结内容不能为空。', 422)
        return call(lambda: service.work_summary(actor['user']['id'], actor['role'], period, start.isoformat(),
                                                 text=summary.text, generated_at=summary.generatedAt.isoformat()))

    @router.get('/workspaces/knowledge-sources')
    def workspace_knowledge_sources(request: Request):
        user = require(request, 'workspace.write')['user']['id']
        return call(lambda: {'items': service.workspace_knowledge(user)})

    @router.get('/workspaces/{id}/knowledge')
    def workspace_knowledge_details(id: str, request: Request):
        user = require(request, 'workbench.read')['user']['id']
        return call(lambda: service.workspace_knowledge_details(user, id))

    @router.post('/workspaces/{id}/knowledge/access')
    def check_workspace_knowledge(id: str, request: Request):
        user = require(request, 'workspace.write')['user']['id']
        return call(lambda: service.check_workspace_knowledge(user, id))

    @router.post('/workspaces/pick-knowledge-path')
    def pick_workspace_path(request: Request, selection: PathSelection):
        require(request, 'workspace.write')
        return {'path': pick_local_path(selection.kind)}

    @router.post('/workspaces', status_code=201)
    async def create_workspace(request: Request):
        user = require(request, 'workspace.write')['user']['id']
        data = await body(request)
        return await run_in_threadpool(call, lambda: service.workspace(user, data))

    @router.patch('/workspaces/{id}')
    async def update_workspace(id: str, request: Request):
        user = require(request, 'workspace.write')['user']['id']
        data = await body(request)
        return await run_in_threadpool(call, lambda: service.workspace(user, data, id))

    @router.get('/tasks/options')
    def task_options(request: Request):
        actor = require(request, 'task.create')
        return call(lambda: service.task_options(actor['role']))

    @router.post('/tasks', status_code=201)
    async def create_task(request: Request):
        actor = require(request, 'task.create')
        user = actor['user']['id']
        fields, files = await task_form(request)
        try:
            fields['relatedWorkspaces'] = json.loads(fields.get('relatedWorkspaces', '[]'))
        except (TypeError, ValueError):
            raise IdentityError('关联工作区格式不正确。', 422) from None
        for field in ('products', 'projects', 'relatedTaskScopes', 'relationships', 'reviewSteps', 'outputSettings'):
            if field in fields:
                try:
                    fields[field] = json.loads(fields[field])
                except (TypeError, ValueError):
                    raise IdentityError('任务产品或项目格式不正确。', 422) from None
        def create():
            with service.runs.db() as db:
                started = {row['task'] for row in db.execute(
                    "SELECT task FROM runs WHERE owner=? AND status<>'prepared'", (user,))}
                return service.create_task(user, fields, files, request.headers.get('idempotency-key'),
                                           role=actor['role'], started=started)
        return await run_in_threadpool(call, create)

    @router.patch('/tasks/{id}')
    async def update_task(id: str, request: Request):
        actor = require(request, 'task.manage')
        user = actor['user']['id']
        files = []
        if request.headers.get('content-type', '').startswith('multipart/form-data'):
            fields, files = await task_form(request)
            try:
                data = json.loads(fields['configuration'])
            except (KeyError, ValueError):
                raise IdentityError('任务配置格式不正确。', 422) from None
            if not isinstance(data, dict):
                raise IdentityError('任务配置必须为对象。', 422)
        else:
            data = await body(request)

        def update():
            with service.runs.db() as db:
                runs = list(db.execute("SELECT task,status FROM runs WHERE owner=?", (user,)))
                if any(row['task'] == id and row['status'] in {'running', 'queued'} for row in runs):
                    raise IdentityError('任务执行中，不能修改任务配置或优先级。', 409)
                priority_only = not files and set(data) == {'priority', 'expectedRevision'}
                if not priority_only and any(row['task'] == id and row['status'] == 'completed' for row in runs):
                    raise IdentityError('已完成任务保留为历史记录，请复制后修改。', 409)
                started = {row['task'] for row in runs if row['status'] != 'prepared'}
                return service.update_task(user, id, data, files=files, role=actor['role'], started=started)
        return await run_in_threadpool(call, update)

    @router.post('/tasks/{id}/actions')
    async def action(id: str, request: Request):
        data = await body(request)
        user = require(request, 'task.manage')['user']['id']
        if data.get('action') == 'delete':
            raise IdentityError('任务及过程文档必须保留，不能删除。', 409)
        from breezepal.scheduling.service import TERMINAL
        if data.get('action') != 'close' and any(r['status'] not in TERMINAL for r in service.runs.list(user, id)):
            raise IdentityError('请通过运行面板控制当前运行。', 409)
        return call(lambda: service.action(user, id, data, request.headers.get("idempotency-key")))

    @router.get('/tasks/{id}/attachments/{attachment}')
    def download(id: str, attachment: str, request: Request):
        user = require(request, 'task.read')['user']['id']
        name, content = service.attachment(user, id, attachment)
        return Response(content, media_type='application/octet-stream', headers={
            'Content-Disposition': "attachment; filename*=UTF-8''" + quote(name, safe=''),
            'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
        })

    return router
