"""Overlay store: product + client YAML files, cached resolve(), versions.

Files live in an overlays dir: product.yaml and <client>.yaml, each keyed by
form name. Framework-free. PUT-style saves rewrite the client file.
"""
from __future__ import annotations

from pathlib import Path

import yaml

from .forms import FORMS
from .layers import FormOverlay, ResolvedForm, check_overlay, merge, resolve

DEFAULT_DIR = Path(__file__).parent / "overlays"


class UnknownForm(KeyError):
    pass


class OverlayStore:
    def __init__(self, directory: Path = DEFAULT_DIR):
        self.dir = Path(directory)
        self._versions: dict[tuple[str, str], int] = {}
        self._cache: dict[tuple[str, str, int], ResolvedForm] = {}

    # ---- files ------------------------------------------------------------ #
    def _read(self, name: str) -> dict:
        p = self.dir / f"{name}.yaml"
        return (yaml.safe_load(p.read_text()) or {}) if p.exists() else {}

    def clients(self) -> list[str]:
        return sorted(p.stem for p in self.dir.glob("*.yaml") if p.stem != "product")

    def forms(self) -> list[str]:
        return list(FORMS)

    def _model(self, form: str):
        if form not in FORMS:
            raise UnknownForm(form)
        return FORMS[form]

    def get_overlay(self, client: str, form: str) -> FormOverlay:
        self._model(form)
        return FormOverlay.model_validate(self._read(client).get(form, {}))

    def product_overlay(self, form: str) -> FormOverlay:
        return FormOverlay.model_validate(self._read("product").get(form, {}))

    # ---- versions / cache ------------------------------------------------- #
    def version(self, client: str, form: str) -> int:
        return self._versions.get((client, form), 1)

    def resolve(self, form: str, client: str, show_hidden: bool = False) -> ResolvedForm:
        key = (form, client, self.version(client, form), show_hidden)
        if key not in self._cache:
            merged = merge(self.product_overlay(form), self.get_overlay(client, form))
            self._cache[key] = resolve(self._model(form), merged, client, show_hidden=show_hidden)
        return self._cache[key]

    def save_overlay(self, client: str, form: str, overlay: FormOverlay) -> list[str]:
        """Validate with check_overlay; on success persist, bump version, clear cache."""
        if errors := check_overlay(self._model(form), overlay):
            return errors
        data = self._read(client)
        data[form] = overlay.model_dump(exclude_none=True, exclude_defaults=True)
        (self.dir / f"{client}.yaml").write_text(yaml.safe_dump(data, sort_keys=False))
        self._versions[(client, form)] = self.version(client, form) + 1
        self._cache.clear()
        return []
