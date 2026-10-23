"""Write fixtures/<form>.<client>.json ({schema,uischema,rjsf}) for every form x client."""
import json
from pathlib import Path

from app.forms.exporters import to_rjsf
from app.forms.store import OverlayStore

out = Path(__file__).resolve().parents[2] / "fixtures"
out.mkdir(exist_ok=True)
store = OverlayStore()
for client in store.clients():
    for form in store.forms():
        rf = store.resolve(form, client)
        spec = {"schema": rf.schema_, "uischema": rf.uischema, "rjsf": to_rjsf(rf)}
        (out / f"{form}.{client}.json").write_text(json.dumps(spec, indent=2) + "\n")
        print("wrote", f"{form}.{client}.json")
