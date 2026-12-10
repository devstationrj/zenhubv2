# Leitor independente: não é Excel desktop. Somente dados fictícios do CI.
from openpyxl import load_workbook
p = "e2e/artifacts/insights/zen-insights.xlsx"
w = load_workbook(p, data_only=False)
assert w.sheetnames == ["Contexto", "Demandas", "Chamados", "Distribuições", "Volume mensal", "Avaliações", "Comparativos", "Demandas por setor"]
d = {r[0]:r[1] for r in w["Chamados"].iter_rows(min_row=2,values_only=True)}
assert d["Chamados registrados"] == 3
assert d["CSAT"] is None
assert all(c.data_type != "f" for s in w for row in s for c in row)
assert all("privado sintético" not in str(c.value).lower() for s in w for row in s for c in row)
print("XLSX: oito abas, leitura independente, células numéricas e ausência de fórmulas aprovadas.")
