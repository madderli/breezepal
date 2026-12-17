from breezepal.agent.tester.agent import TesterAgent
from breezepal.model.entity.requirement import Requirement
from breezepal.runtime.context import AgentContext
from breezepal.runtime.runtime import Runtime
from breezepal.runtime.workflow import Workflow


class FakeRuntime:

    def __init__(self) -> None:
        self.received_context = None

    def start(
        self,
        workflow,
        context,
        checkpoint_path,
    ):

        self.received_context = context

        from types import SimpleNamespace
        return SimpleNamespace(context=context.snapshot(), status="waiting_review")


def test_tester_agent_accepts_requirement():

    requirement = Requirement(
        id = "REQ001",
        title = "新增微信支付",
        content = "患者可以使用微信完成支付。",
    )

    runtime = FakeRuntime()

    workflow = object.__new__(Workflow)

    agent = TesterAgent(
        runtime = runtime,
        workflow = workflow,
        locale = "zh-CN",
    )

    result = agent.run(requirement)

    assert isinstance(
        result,
        AgentContext,
    )

    assert (
        result.get("requirement")
        == requirement
    )

    assert (
        runtime.received_context.get("requirement")
        == result.get("requirement")
    )