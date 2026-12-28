"""Execute published instructions as a text-only Skill with a reviewable result."""
import json

from breezepal.runtime.llm.models import ChatMessage, LLMRequest
from breezepal.runtime.skill import Skill


class InstructionSkill(Skill):
    def __init__(self, gateway, model):
        self.gateway = gateway
        self.model = model

    def can_auto_authorize(self):
        return True

    def review_subject(self, context):
        return context.get(f"steps.{context.get('step_id')}.skill_result")

    def can_auto_accept(self, context):
        return bool(self.review_subject(context))

    def execute(self, context):
        requirement = context.get('requirement')
        instructions = context.get('skill_instructions')
        locale = context.get_locale()
        if locale in ('zh-CN', 'en-US'):
            language = '中文' if locale == 'zh-CN' else '英文'
            instructions += f'\n\n任务交付语言：请使用{language}编写交付内容。保留引用原文、专有名称和固定字段。'
        if supplement := context.get('step_supplement'):
            instructions += '\n\n本步骤补充说明：' + supplement
        content = requirement.content
        previous = {key: value for key, value in context.get('step_inputs', {}).items() if key != 'requirement'}
        if previous:
            content += '\n\n前序步骤产出：\n' + json.dumps(previous, ensure_ascii=False, default=str)
        response = self.gateway.chat(LLMRequest(model=self.model, messages=[
            ChatMessage(role='system', content=instructions),
            ChatMessage(role='user', content=content),
        ]))
        result = response.content.strip()
        if not result:
            raise ValueError('技能没有返回结果。')
        context.set(f"steps.{context.get('step_id')}.skill_result", result)
