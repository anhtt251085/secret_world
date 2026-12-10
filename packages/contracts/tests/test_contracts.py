from tla_behavior import DEFAULT_CATALOG
from tla_contracts import ActionProposal, ActionType
from tla_contracts.export import main as export_main


def test_action_types_match_behavior_catalog():
    assert sorted(a.value for a in ActionType) == DEFAULT_CATALOG.ids()


def test_proposal_rejects_unknown_fields_and_actions():
    import pytest
    from pydantic import ValidationError

    ok = ActionProposal.model_validate({"speech": "hi", "lang": "vi", "action": {"type": "read"}})
    assert ok.action is not None and ok.action.type is ActionType.read
    with pytest.raises(ValidationError):
        ActionProposal.model_validate({"speech": "hi", "lang": "en", "action": {"type": "buy_item"}})
    with pytest.raises(ValidationError):
        ActionProposal.model_validate({"speech": "hi", "lang": "en", "url": "http://x"})


def test_exported_schemas_are_current():
    assert export_main(["--check"]) == 0
