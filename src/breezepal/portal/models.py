"""Editable portal drafts, before M04 resolves a Runtime task bundle.

These describe the user's planning form, not Run state. Lifecycle, ownership,
IDs, attachment handles and group membership are server-owned records.
"""
from datetime import datetime
from typing import Annotated, Literal
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

TaskLabels = Annotated[list[Annotated[str, Field(min_length=1, max_length=120)]], Field(max_length=100)]


def clean_list_entries(value):
    if not isinstance(value, list):
        raise ValueError('请使用列表填写多个值')
    if any(not isinstance(item, str) or not item.strip() or any(c in item for c in ('\n', '\r', '\x00')) for item in value):
        raise ValueError('列表内容不能为空或包含换行')
    entries = [item.strip() for item in value]
    if len(set(entries)) != len(entries):
        raise ValueError('列表内容不能重复')
    return entries


class Draft(BaseModel):
    model_config = ConfigDict(extra='forbid')
    id: str = Field(pattern=r'^[A-Za-z0-9_-]{1,80}$')

    @field_validator('*', mode='before')
    @classmethod
    def clean(cls, value, info):
        if isinstance(value, str):
            if info.field_name != 'description' and ('\n' in value or '\r' in value):
                raise ValueError('请使用单行内容')
            if '\x00' in value:
                raise ValueError('不能包含空字符')
            return value.strip()
        return value


class WorkspaceDraft(Draft):
    shortName: str = Field(default='', pattern=r'^(?:[A-Z0-9]{1,4})?$')
    knowledgeSourceIds: list[Annotated[str, Field(pattern=r'^[0-9a-f]{32}$')]] = Field(default_factory=list, max_length=100)

    description: str = Field(default='', max_length=2000)
    products: list[Annotated[str, Field(min_length=1, max_length=120)]] = Field(default_factory=list, max_length=100)
    projects: list[Annotated[str, Field(min_length=1, max_length=120)]] = Field(default_factory=list, max_length=100)
    knowledgeDirectories: list[Annotated[str, Field(min_length=1, max_length=2000)]] = Field(default_factory=list, max_length=100)

    @field_validator('products', 'projects', 'knowledgeDirectories', mode='before')
    @classmethod
    def clean_entries(cls, value):
        return clean_list_entries(value)

    outputDirectory: str = Field(default='', max_length=2000)
    name: str = Field(min_length=1, max_length=120)
    subtitle: str = Field(default='', max_length=2000)
    knowledge: str = Field(default='', max_length=4000)
    product: str = Field(default='', max_length=120)
    project: str = Field(default='', max_length=120)


class TaskOutputSetting(BaseModel):
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)
    stepId: str = Field(min_length=1, max_length=120)
    outputId: str = Field(min_length=1, max_length=120)
    deliverable: bool
    directory: str = Field(default='', max_length=2000)


class TaskDraft(Draft):
    planType: Literal['manual', 'scheduled', 'recurring'] = 'manual'
    planAt: str = Field(default='', pattern=r'^(?:[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2})?$')
    planInterval: Literal['', 'daily', 'weekly', 'monthly', 'weekdays'] = ''
    expectedDeliveryAt: str = Field(default='', pattern=r'^(?:[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2})?$')
    products: TaskLabels = Field(default_factory=list)
    projects: TaskLabels = Field(default_factory=list)
    outputDirectory: str = Field(default='', max_length=2000)
    outputSettings: list[TaskOutputSetting] = Field(default_factory=list, max_length=500)
    priority: Literal['urgent', 'high', 'medium', 'low'] = 'medium'
    title: str = Field(min_length=1, max_length=200)
    workspace: str = Field(min_length=1, max_length=80)
    workflow: str = Field(default='', max_length=120)
    skill: str = Field(default='', max_length=120)
    executionType: Literal['', 'workflow', 'skill'] = ''
    reviewSteps: list[str] = Field(default_factory=list, max_length=100)
    description: str = Field(default='', max_length=100000)
    version: str = Field(default='未指定', min_length=1, max_length=120)
    environment: str = Field(default='', max_length=500)
    locale: Literal['zh-CN', 'en-US'] = 'zh-CN'
    taskType: Literal['requirement', 'incremental', 'defect', 'regression'] = 'requirement'
    analysisStrategy: Literal['inherit', 'simple', 'standard', 'deep'] = 'inherit'
    reviewMode: Literal['inherit', 'manual', 'auto', 'combination'] = 'manual'
    testCasesPath: str = Field(default='', max_length=500)

    @model_validator(mode='after')
    def validate_plan(self):
        if bool(self.planAt) != (self.planType != 'manual'):
            raise ValueError('预约任务和周期任务需要填写计划时间。')
        if bool(self.planInterval) != (self.planType == 'recurring'):
            raise ValueError('仅周期任务需要设置重复周期。')
        return self

    @field_validator('expectedDeliveryAt', 'planAt')
    @classmethod
    def validate_expected_delivery(cls, value: str) -> str:
        if value:
            datetime.fromisoformat(value)
        return value

    @field_validator('products', 'projects', mode='before')
    @classmethod
    def clean_entries(cls, value):
        return clean_list_entries(value)
