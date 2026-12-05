"""Check the emitted PDFs exported by testOperationProgressBrowser.ts with ATMA_PDF_OUTPUT."""
import sys
from pathlib import Path

from pypdf import PdfReader

folder = Path(sys.argv[1])


def document(name):
    reader = PdfReader(folder / name)
    return " ".join(" ".join(page.extract_text().split()) for page in reader.pages)


mandate = document("MANDATE.pdf")
contract, annexes = mandate.split("Anexo I | Identificación", 1)
first, annexes = annexes.split("Anexo II | Liquidación", 1)
second, third = annexes.split("Anexo III | Remito", 1)
note = document("PAGARE.pdf")

for section in (contract, first, second, third, note):
    assert "Cliente sintético" in section and "12345678" in section

for annex in (first, second, third):
    assert "Contrato CH-000001" in annex and "Horno Atma" in annex

for section in (first, third, note):
    assert "Domicilio demo, Lincoln, Buenos Aires, 6070" in section

assert "20123456786" in contract and "Domicilio demo" in contract
assert "1.740.000,00" in note and "05/11/2027" in note
print("PDF emitidos verificados: contrato, anexos I, II y III y pagaré.")
