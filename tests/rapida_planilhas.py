"""Planilhas da Análise rápida: o modelo e a planilha de teste (dados fictícios). Uso: python3 tests/rapida_planilhas.py"""
import random
import sys
from pathlib import Path
RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ))
from datetime import datetime
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font
from openpyxl.drawing.image import Image as XLImage
from estilo_planilha import (MATA, FOLHA, COBRE, SUPERFICIE, TINTA, TINTA_SUAVE, TINTA_CLARA, FOLHA_TINTA, COBRE_TINTA,
                             SERIFA, SANS, BORDA, BORDA_BAIXO, UFS, _fill, _cabecalho, _corpo, _larguras, _lista)

COLUNAS = ["id_pessoa", "resultado", "municipio", "uf", "bairro", "data_coleta", "data_nascimento", "idade",
           "sexo", "teste", "zona", "observacoes"]
OBRIG = {"id_pessoa", "resultado", "municipio", "uf"}
EXEMPLOS = [
    ["P-0001", "Positivo", "Natal", "RN", "Felipe Camarão", datetime(2026, 3, 10), datetime(1998, 3, 14), "", "F", "Teste rápido", "Urbana", "linha de exemplo: apague antes de enviar"],
    ["P-0002", "Negativo", "Parnamirim", "RN", "Nova Parnamirim", datetime(2026, 3, 10), "", 34, "M", "Teste rápido", "Urbana", "linha de exemplo: idade em anos, sem data de nascimento"],
    ["P-0003", "Inconclusivo", "Macaíba", "RN", "", datetime(2026, 3, 11), "", "2 anos e 6 meses", "F", "Teste rápido", "Rural", "linha de exemplo: sem resultado não entra no cálculo"],
]

wb = Workbook()

# ---------------------------------------------------------------- Leia-me
ws = wb.active
ws.title = "Leia-me"
ws.sheet_view.showGridLines = False
ws.sheet_properties.tabColor = MATA
_larguras(ws, {"A": 3, "B": 110})
img = XLImage(str(RAIZ / "site/brand/piraja-simbolo-cor.png"))
img.height, img.width = 58, int(58 * img.width / img.height)
ws.add_image(img, "B2")
ws.row_dimensions[2].height = 48
l = 5
ws.cell(l, 2, "Modelo de planilha — Análise rápida do Pirajá").font = Font(name=SERIFA, size=20, bold=True, color=MATA)
ws.row_dimensions[l].height = 30
ws.cell(l + 1, 2, "LEIA ANTES DE PREENCHER").font = Font(name=SANS, size=10, bold=True, color=COBRE)
ws.cell(l + 1, 2).border = BORDA_BAIXO
l += 3
paragrafos = [
    ("Para qualquer teste ou agravo com resultado positivo ou negativo: sorologia, teste rápido, PCR, baciloscopia, triagem de escola, inquérito domiciliar. "
     "O Pirajá calcula a positividade com IC 95%, o mapa por município e bairro, as faixas etárias do IBGE, a curva por semana epidemiológica e os fatores associados.", False),
    ("UMA LINHA POR PESSOA (OU POR AMOSTRA). Só quatro colunas são obrigatórias: id_pessoa, resultado, municipio e uf. As outras são opcionais: "
     "preencha as que você tiver e apague as que não usar.", True),
    ("Qualquer coluna nova que você criar (por exemplo: zona, escola, gestante, vacinado) entra sozinha em Fatores associados. "
     "Use um nome curto, sem acentos nem espaços, e poucos valores diferentes (como Sim/Não ou Urbana/Rural).", False),
    ("Não precisa ser este modelo. O Pirajá também aceita a planilha que você já tem: ao enviar, você confere qual coluna é o quê. "
     "Este modelo só evita esse passo.", False),
    ("COMO AS PESSOAS FORAM ESCOLHIDAS? Responda na aba Config_Analise. Se elas procuraram o serviço ou foram notificadas, o relatório fala em "
     "POSITIVIDADE (positivos entre quem foi testado). Só quando o teste foi feito numa amostra planejada ou no grupo inteiro (todos os alunos de uma escola, "
     "todas as casas de um bairro) o relatório pode falar em PREVALÊNCIA daquele grupo.", True),
    ("As linhas da aba Dados que dizem \"linha de exemplo\" mostram o formato esperado. Apague-as antes de enviar.", False),
    ("A planilha é lida no seu aparelho e nunca é enviada a um servidor. Não coloque nome, CPF ou endereço: um código por pessoa basta.", False),
]
for texto, destaque in paragrafos:
    c = ws.cell(l, 2, texto)
    c.font = Font(name=SANS, size=11.5, color=MATA if destaque else TINTA)
    c.alignment = Alignment(wrap_text=True, vertical="top")
    if destaque:
        c.fill = _fill(FOLHA_TINTA)
    ws.row_dimensions[l].height = max(18, 16 * (len(texto) // 105 + 1) + 6)
    l += 2
ws.cell(l, 2, "Abas deste arquivo").font = Font(name=SERIFA, size=14, bold=True, color=MATA)
l += 1
for nome, desc in [("Dados", "onde você registra os resultados, uma linha por pessoa."),
                   ("Legenda", "o que é cada coluna e quais são obrigatórias."),
                   ("Valores_Aceitos", "as grafias que o Pirajá entende em resultado, sexo, datas e idade."),
                   ("Config_Analise", "como as pessoas foram escolhidas e qual é o grupo estudado.")]:
    ws.cell(l, 2, f"{nome}  —  {desc}").font = Font(name=SANS, size=11, color=TINTA_SUAVE)
    l += 1

# ---------------------------------------------------------------- Dados
wd = wb.create_sheet("Dados")
wd.sheet_properties.tabColor = FOLHA
wd.append(COLUNAS)
for e in EXEMPLOS:
    wd.append(e)
_cabecalho(wd)
for cell in wd[1]:
    if cell.value in OBRIG:
        cell.fill = _fill(COBRE)
_corpo(wd, 2)
for row in wd.iter_rows(min_row=2, max_row=1 + len(EXEMPLOS)):
    for cell in row:
        cell.font = Font(name=SANS, size=11, italic=True, color=TINTA_CLARA)
wd.freeze_panes = "B2"
_larguras(wd, {"A": 14, "B": 15, "C": 20, "D": 7, "E": 22, "F": 14, "G": 17, "H": 18, "I": 9, "J": 18, "K": 12, "L": 46})
for col in "FG":
    for r in range(2, 5001):
        wd[f"{col}{r}"].number_format = "dd/mm/yyyy"
_lista(wd, ["Positivo", "Negativo", "Inconclusivo"], "B2:B5000", "Resultado",
       "Valor fora da lista. O Pirajá aceita outras grafias (veja Valores_Aceitos), e você confere ao enviar.")
_lista(wd, UFS, "D2:D5000", "UF", "Use a sigla da UF, por exemplo RN.")
_lista(wd, ["F", "M", "Ignorado"], "I2:I5000", "Sexo", "Use F, M ou Ignorado.")
wd.auto_filter.ref = "A1:L1"

# ---------------------------------------------------------------- Legenda
wl = wb.create_sheet("Legenda")
wl.sheet_properties.tabColor = FOLHA
wl.append(["Coluna", "Obrigatória?", "O que é", "Exemplo"])
for linha in [
    ["id_pessoa", "Sim", "Código único da pessoa ou da amostra. Não use nome nem CPF.", "P-0001"],
    ["resultado", "Sim", "Resultado do teste: positivo, negativo ou sem resultado (veja Valores_Aceitos).", "Positivo"],
    ["municipio", "Sim", "Município de residência (é o que vai para o mapa).", "Natal"],
    ["uf", "Sim", "Sigla da UF do município. Evita confusão entre municípios com o mesmo nome.", "RN"],
    ["bairro", "Não", "Bairro de residência, para o mapa por bairro.", "Felipe Camarão"],
    ["data_coleta", "Não", "Data da coleta ou do teste. Gera a curva por semana epidemiológica.", "10/03/2026"],
    ["data_nascimento", "Não", "Data de nascimento. Com data_coleta, o Pirajá calcula a idade exata.", "14/03/1998"],
    ["idade", "Não", "Idade, se não houver data de nascimento.", "34 ou 2 anos e 6 meses"],
    ["sexo", "Não", "Sexo da pessoa.", "F"],
    ["teste", "Não", "Nome do teste ou do agravo. Com mais de um, o relatório compara os testes.", "Teste rápido"],
    ["zona", "Não", "Exemplo de coluna extra: qualquer coluna assim entra em Fatores associados.", "Urbana"],
    ["observacoes", "Não", "Anotações livres. Não entram em nenhuma conta.", ""],
]:
    wl.append(linha)
_cabecalho(wl)
_corpo(wl)
for row in wl.iter_rows(min_row=2):
    row[0].font = Font(name=SANS, size=11, bold=True, color=MATA)
    if row[1].value == "Sim":
        row[1].fill, row[1].font = _fill(COBRE_TINTA), Font(name=SANS, size=11, bold=True, color=COBRE)
_larguras(wl, {"A": 18, "B": 14, "C": 80, "D": 26})
wl.freeze_panes = "A2"

# ---------------------------------------------------------------- Valores aceitos
wv = wb.create_sheet("Valores_Aceitos")
wv.sheet_properties.tabColor = FOLHA
wv.append(["Coluna", "Vira", "Grafias aceitas (maiúsculas, minúsculas e acentos não importam)"])
for linha in [
    ["resultado", "Positivo", "Positivo, Pos, +, Reagente, Detectável, Detectado, Presente, Sim, 1"],
    ["resultado", "Negativo", "Negativo, Neg, -, Não reagente, NR, Não detectável, Não detectado, Ausente, Não, 0"],
    ["resultado", "Sem resultado", "Inconclusivo, Indeterminado, Inválido, Amostra insuficiente, célula vazia (fica fora do cálculo)"],
    ["sexo", "F / M", "F, Fem, Feminino, Mulher · M, Masc, Masculino, Homem · Ignorado, I, vazio"],
    ["data_coleta e data_nascimento", "Data", "dd/mm/aaaa, aaaa-mm-dd ou data do próprio Excel. Datas ambíguas são mostradas para você conferir ao enviar."],
    ["idade", "Anos", "34 · 34 anos · 2 anos e 6 meses · 8 meses · 15 dias"],
    ["municipio", "Município do IBGE", "Nome como no IBGE, com ou sem acento. Grafias diferentes recebem uma sugestão ao enviar (ex.: Parnamirin → Parnamirim)."],
]:
    wv.append(linha)
_cabecalho(wv)
_corpo(wv)
for row in wv.iter_rows(min_row=2):
    row[0].font = Font(name=SANS, size=11, bold=True, color=MATA)
    cor = {"Positivo": COBRE, "Negativo": FOLHA}.get(row[1].value)
    if cor:
        row[1].fill = _fill(COBRE_TINTA if cor == COBRE else FOLHA_TINTA)
        row[1].font = Font(name=SANS, size=11, bold=True, color=cor)
_larguras(wv, {"A": 30, "B": 20, "C": 100})
wv.freeze_panes = "A2"

# ---------------------------------------------------------------- Config_Analise
wc = wb.create_sheet("Config_Analise")
wc.sheet_properties.tabColor = MATA
wc.append(["Parâmetro", "Valor", "Explicação"])
ESCOLHA = ["Procuraram o serviço ou foram notificadas", "Amostra planejada ou grupo inteiro"]
wc.append(["Como as pessoas foram escolhidas", ESCOLHA[0],
           "Procuraram o serviço ou foram notificadas: o relatório fala em positividade entre testados. "
           "Amostra planejada ou grupo inteiro (todos os alunos de uma escola, sorteio de casas): o relatório pode falar em prevalência desse grupo."])
wc.append(["Grupo estudado", "", "Opcional. Ex.: alunos das escolas municipais de Natal, gestantes atendidas na UBS X. Aparece no título do relatório."])
_cabecalho(wc)
_corpo(wc, zebra=False)
for row in wc.iter_rows(min_row=2):
    row[0].font = Font(name=SANS, size=11, bold=True, color=MATA)
    row[1].fill = _fill("FFF8E6")
    row[2].font = Font(name=SANS, size=11, color=TINTA_SUAVE)
wc.row_dimensions[2].height = 64
wc.row_dimensions[3].height = 36
_larguras(wc, {"A": 32, "B": 42, "C": 90})
_lista(wc, ESCOLHA, "B2", "Como as pessoas foram escolhidas", "Escolha uma das duas opções.")
wc["A5"] = "Células em amarelo: preencha. O resto desta aba não muda."
wc["A5"].font = Font(name=SANS, size=10, italic=True, color=TINTA_SUAVE)

wb.active = 1
wb.save(RAIZ / "site/exemplos/Modelo_Analise_Rapida_Piraja.xlsx")
print("modelo ok")


# ---------------------------------------------------------------- planilha de teste (dados fictícios)
# Uma planilha "de verdade", fora do modelo: nomes de coluna próprios, grafias variadas
# de resultado, um município com erro de digitação e datas em texto, para mostrar o
# passo de conferir colunas e valores.
def planilha_teste():
    rnd = random.Random(2026)
    municipios = [("Natal", 420), ("Parnamirim", 190), ("Mossoró", 160), ("São Gonçalo do Amarante", 110), ("Macaíba", 100),
                  ("Ceará-Mirim", 80), ("Caicó", 75), ("Extremoz", 55), ("São José de Mipibu", 50), ("Currais Novos", 45),
                  ("Nísia Floresta", 40), ("Assu", 40), ("Pau dos Ferros", 35), ("Santa Cruz", 30), ("João Câmara", 30)]
    bairros_natal = ["Alecrim", "Lagoa Nova", "Felipe Camarão", "Ponta Negra", "Tirol", "Petrópolis", "Capim Macio", "Planalto",
                     "Pajuçara", "Lagoa Azul", "Potengi", "Redinha", "Bom Pastor", "Quintas", "Nordeste", "Cidade da Esperança",
                     "Candelária", "Neópolis", "Pitimbu", "Nova Descoberta"]
    risco_bairro = {"Felipe Camarão": 1.8, "Lagoa Azul": 1.6, "Redinha": 1.5, "Bom Pastor": 1.5, "Planalto": 1.4,
                    "Tirol": 0.5, "Petrópolis": 0.5, "Capim Macio": 0.6, "Ponta Negra": 0.7}
    risco_mun = {"Mossoró": 1.3, "Ceará-Mirim": 1.4, "Extremoz": 1.5, "Caicó": 0.7, "Currais Novos": 0.8}
    linhas = []
    n = 0
    for mun, qtd in municipios:
        for _ in range(qtd):
            n += 1
            sexo = rnd.choice(["F", "F", "M", "Fem", "Masc"])
            idade = max(13, min(85, int(rnd.gauss(33, 13))))
            zona = "Rural" if rnd.random() < (0.12 if mun == "Natal" else 0.35) else "Urbana"
            bairro = rnd.choice(bairros_natal) if mun == "Natal" else ""
            r = 0.10 * risco_mun.get(mun, 1.0) * risco_bairro.get(bairro, 1.0) * (1.7 if zona == "Rural" else 1.0)
            r *= 1.8 if 18 <= idade < 30 else 1.0 if idade < 50 else 0.6
            pos = rnd.random() < min(r, 0.9)
            if rnd.random() < 0.012:
                res = rnd.choice(["Inválido", "Indeterminado"])
            elif pos:
                res = rnd.choices(["Reagente", "REAGENTE", "POS."], [0.85, 0.12, 0.03])[0]
            else:
                res = rnd.choices(["Não reagente", "NR"], [0.94, 0.06])[0]
            coleta = datetime(2026, 3, 2) + __import__("datetime").timedelta(days=int(rnd.random() ** 0.8 * 88))
            nasc = coleta.replace(year=coleta.year - idade) - __import__("datetime").timedelta(days=rnd.randint(0, 360))
            dt_coleta = coleta if rnd.random() > 0.05 else coleta.strftime("%d/%m/%Y")
            gest = (rnd.choice(["Sim", "Não", "Não", "Não"]) if sexo in ("F", "Fem") and 15 <= idade <= 45 else "Não se aplica")
            nome_mun = "Parnamirin" if mun == "Parnamirim" and rnd.random() < 0.2 else mun
            linhas.append([f"A{n:04d}", res, nome_mun, "RN", bairro, dt_coleta, nasc if rnd.random() > 0.08 else None,
                           sexo, zona, gest, "Teste rápido"])
    rnd.shuffle(linhas)
    # um código repetido (segunda coleta da mesma pessoa) e uma data impossível em texto
    linhas.append([linhas[10][0], "Não reagente", linhas[10][2], "RN", linhas[10][4], datetime(2026, 5, 20), linhas[10][6],
                   linhas[10][7], linhas[10][8], linhas[10][9], "Teste rápido"])
    linhas[20][5] = "31/02/2026"
    wb = Workbook()
    ws = wb.active
    ws.title = "inquerito"
    ws.append(["cod_amostra", "resultado_TR", "municipio_res", "UF", "bairro", "dt_coleta", "dt_nasc", "sexo", "zona", "gestante", "tipo_teste"])
    for l in linhas:
        ws.append(l)
    for row in ws.iter_rows(min_row=2):
        for c in (row[5], row[6]):
            if isinstance(c.value, datetime):
                c.number_format = "dd/mm/yyyy"
    for col, w in zip("ABCDEFGHIJK", [12, 14, 26, 5, 20, 12, 12, 7, 9, 14, 13]):
        ws.column_dimensions[col].width = w
    wb.save(RAIZ / "site/exemplos/Planilha_Teste_Analise_Rapida.xlsx")
    print("planilha de teste ok:", len(linhas), "linhas")


planilha_teste()
