"""Secrets belong in the OS credential vault, never Markdown or SQLite."""
import keyring
from breezepal.identity.service import IdentityError


class CredentialVault:
    service = 'BreezePal'
    legacy_service = 'BeIvyMate'

    def _backend(self):
        backend = keyring.get_keyring()
        # Fail closed: do not permit plaintext or third-party fallback backends.
        if not type(backend).__module__.startswith((
            'keyring.backends.macOS', 'keyring.backends.Windows', 'keyring.backends.SecretService'
        )):
            raise IdentityError('系统安全凭据库不可用；不会改用明文保存。', 503)
        return backend

    def save(self, user_id: str, connection: str, secret: str):
        try:
            self._backend().set_password(self.service, f'{user_id}:{connection}', secret)
        except IdentityError:
            raise
        except Exception:
            raise IdentityError('无法写入系统凭据库，请检查系统授权。', 503) from None

    def get(self, user_id: str, connection: str):
        try:
            backend = self._backend()
            account = f'{user_id}:{connection}'
            secret = backend.get_password(self.service, account)
            return backend.get_password(self.legacy_service, account) if secret is None else secret
        except IdentityError:
            raise
        except Exception:
            raise IdentityError('无法读取系统凭据库，请检查系统授权。', 503) from None

    def delete(self, user_id: str, connection: str):
        try:
            backend = self._backend()
            account = f'{user_id}:{connection}'
            # Delete the legacy entry first so a retry cannot expose an old secret.
            for service in (self.legacy_service, self.service):
                if backend.get_password(service, account) is not None:
                    backend.delete_password(service, account)
        except keyring.errors.PasswordDeleteError:
            raise IdentityError('凭据删除失败，请检查系统授权后重试。', 503) from None
        except IdentityError:
            raise
        except Exception:
            raise IdentityError('无法访问系统凭据库。', 503) from None
