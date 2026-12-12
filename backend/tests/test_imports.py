import ast
from pathlib import Path

FORBIDDEN_MODULES = {"fastapi", "sqlalchemy", "geoalchemy2", "pydantic", "httpx"}


def _imported_roots(py_file: Path) -> set[str]:
    tree = ast.parse(py_file.read_text(encoding="utf-8"))
    roots: set[str] = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                roots.add(alias.name.split(".")[0])
        elif isinstance(node, ast.ImportFrom) and node.module:
            roots.add(node.module.split(".")[0])
    return roots


def test_geo_and_scoring_have_no_framework_imports() -> None:
    """Verify app/geo and app/scoring never import web, ORM, or HTTP frameworks."""
    app_dir = Path(__file__).resolve().parent.parent / "app"
    for package in ("geo", "scoring"):
        for py_file in (app_dir / package).glob("*.py"):
            imports = _imported_roots(py_file)
            forbidden = imports & FORBIDDEN_MODULES
            assert not forbidden, f"{py_file} imports forbidden modules: {forbidden}"
