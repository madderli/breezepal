"""Isolated real-HTTP acceptance server. Never uses a developer's account database."""
from pathlib import Path
import tempfile
import uvicorn
from breezepal.application.web import create_app

if __name__ == '__main__':
    import os
    fixture = os.environ.get('BREEZEPAL_UI_MODEL_FIXTURE') == '1'
    if fixture:
        from offline_model import install
        install()
    with tempfile.TemporaryDirectory(prefix='breezepal-m02-test-') as directory:
        uvicorn.run(create_app(Path(directory), 'browser-test-initialization',
                               workflow_root=Path(__file__).resolve().parents[2] / 'resources/configuration/workflow',
                               builtin_skill_root=Path(__file__).resolve().parents[1] / 'fixtures/legacy-resources/skills'
                               if fixture else None),
                    host='127.0.0.1', port=8001, access_log=False)
