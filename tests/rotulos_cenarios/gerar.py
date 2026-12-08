import gzip, json, random, sys
import openpyxl
import os
RAIZ = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
GEO = os.path.join(RAIZ, 'site/geo')
SAIDA = sys.argv[1] if len(sys.argv) > 1 else '/tmp/rotulos-cenarios'
os.makedirs(SAIDA, exist_ok=True)
BASE = os.path.join(RAIZ, 'site/exemplos/Planilha_Teste_Piraja.xlsx')
idx = json.load(gzip.open(f'{GEO}/municipios_indice.json.gz'))
mun_uf = {}
for _, n, u in idx: mun_uf.setdefault(u, []).append(n)
def bairros(uf, mun):
    d = json.load(gzip.open(f'{GEO}/malha_bairros_2022/{uf}.geojson.gz'))
    return sorted({f['properties']['nome'] for f in d['features'] if f['properties']['municipio'] == mun})
rng = random.Random(42)
GRANDE_SP = ["São Paulo","Guarulhos","Osasco","Santo André","São Bernardo do Campo","São Caetano do Sul","Diadema","Mauá",
  "Carapicuíba","Barueri","Cotia","Taboão da Serra","Embu das Artes","Itapecerica da Serra","Ferraz de Vasconcelos","Poá",
  "Suzano","Mogi das Cruzes","Itaquaquecetuba","Arujá","Santana de Parnaíba","Jandira","Itapevi","Franco da Rocha","Caieiras",
  "Mairiporã","Ribeirão Pires","Rio Grande da Serra","Campinas","Sorocaba","Santos","São Vicente","Guarujá","Jundiaí",
  "Ribeirão Preto","Bauru","Praia Grande","Cubatão","Hortolândia","Sumaré"]
NE = [("Recife","PE"),("Olinda","PE"),("Jaboatão dos Guararapes","PE"),("Paulista","PE"),("Cabo de Santo Agostinho","PE"),
  ("Igarassu","PE"),("Camaragibe","PE"),("São Lourenço da Mata","PE"),("Ipojuca","PE"),("Goiana","PE"),
  ("João Pessoa","PB"),("Cabedelo","PB"),("Bayeux","PB"),("Santa Rita","PB"),("Conde","PB"),
  ("Natal","RN"),("Parnamirim","RN"),("São Gonçalo do Amarante","RN"),("Macaíba","RN"),("Extremoz","RN"),("Ceará-Mirim","RN"),
  ("Maceió","AL"),("Marechal Deodoro","AL"),("Rio Largo","AL"),("Aracaju","SE"),("Nossa Senhora do Socorro","SE"),
  ("Fortaleza","CE"),("Caucaia","CE"),("Maracanaú","CE"),("Eusébio","CE")]
def todos_br(n):
    t = [(nm, u) for u, l in mun_uf.items() for nm in l]
    return rng.sample(t, n)
cen = {
  'grande_sp': [(m, 'SP', '') for m in GRANDE_SP],
  'nordeste_litoral': [(m, u, '') for m, u in NE],
  'brasil_120': [(m, u, '') for m, u in todos_br(120)],
  'poucos_5': [("Manaus","AM",""),("Cuiabá","MT",""),("Porto Alegre","RS",""),("Salvador","BA",""),("Palmas","TO","")],
  'bairros_recife': [(b, 'Recife', 'PE') for b in rng.sample(bairros('PE','Recife'), 35)],
  'bairros_bh': [(b, 'Belo Horizonte', 'MG') for b in rng.sample(bairros('MG','Belo Horizonte'), 60)],
  'bairros_rio': [(b, 'Rio de Janeiro', 'RJ') for b in rng.sample(bairros('RJ','Rio de Janeiro'), 40)],
}
for nome, lugares in cen.items():
    wb = openpyxl.load_workbook(BASE)
    ws = wb['Dados']
    cab = [c.value for c in ws[1]]
    cb, cm, cu = cab.index('bairro'), cab.index('municipio'), cab.index('uf')
    ids = {}
    for row in ws.iter_rows(min_row=2):
        pid = row[0].value
        if pid not in ids:
            l = lugares[len(ids) % len(lugares)] if len(ids) < 3 * len(lugares) else rng.choice(lugares)
            ids[pid] = l
        l = ids[pid]
        if len(l) == 3 and l[2] and l[1] not in mun_uf:  # (bairro, municipio, uf)
            pass
        if nome.startswith('bairros_'):
            row[cb].value, row[cm].value, row[cu].value = l[0], l[1], l[2]
        else:
            row[cb].value, row[cm].value, row[cu].value = None, l[0], l[1]
    wb.save(os.path.join(SAIDA, f'{nome}.xlsx')); print(nome, len(lugares), 'lugares,', len(ids), 'pacientes')
