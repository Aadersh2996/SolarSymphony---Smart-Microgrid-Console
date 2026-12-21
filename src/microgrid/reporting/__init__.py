"""Publication figures and editable academic Word report generation."""

from .docx_report import generate_academic_docx
from .figures import generate_all_figures

__all__ = ["generate_academic_docx", "generate_all_figures"]
