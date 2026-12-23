#!/usr/bin/env python3
"""Writes web/foods-it.js: Italian foods that are not in web/foods.json.

The values per 100 g come only from USDA FoodData Central (public domain). This file adds the Italian name, the category, the
other names and the portions. To add a food, write a line in ELENCO, then:
  1. download the "SR Legacy" and "FNDDS (Survey)" JSON files from https://fdc.nal.usda.gov/download-datasets and unpack them in an
     empty folder
  2. python3 -I tools/foods-it.py <sr_legacy.json> <survey.json>
  3. node --test tests/*.test.js    (a code used twice, an energy that cannot be true, a sentence that now finds another food)

Line: USDA code | name | category | other names (;) | portions "label=grams" (;)
Portions: the USDA ones, or the standard Italian ones (LARN: pizza 350 g, wine 125 ml, beer 330 ml, spirits 40 ml, a glass 200 ml).
Where the American portion is not like the Italian one there is none, and the app marks the grams as an estimate.
Other names: never a generic word («pane», «formaggio»), never the name of another food.
"""
import json
import os
import sys

# key in the app -> number of the USDA nutrient
CHIAVI = {'kcal': 208, 'prot': 203, 'carb': 205, 'fat': 204, 'fiber': 291, 'sugar': 269, 'sat': 606, 'mufa': 645, 'pufa': 646, 'trans': 605, 'chol': 601,
          'na': 307, 'k': 306, 'ca': 301, 'mg': 304, 'p': 305, 'fe': 303, 'zn': 309, 'cu': 312, 'se': 317, 'vita': 320, 'vitc': 401, 'vitd': 328, 'vite': 323,
          'vitk': 430, 'b6': 415, 'folate': 435, 'b12': 418, 'choline': 421, 'ala': 851, 'epa': 629, 'dha': 621}

ELENCO = """
167945 | Focaccia | cereali | pane focaccia; focaccia genovese; focaccia ligure; focaccia all'olio; focaccia bianca; schiacciata; pizza bianca | 1 fetta=57; 1 pezzo=57
2707652 | Bruschetta al pomodoro | cereali | bruschetta | 1 bruschetta=43
174929 | Grissini | cereali | | 1 grissino=6
174981 | Fette biscottate | cereali | | 1 fetta=10
170250 | Gallette di riso | cereali | gallette; gallette di riso integrale | 1 galletta=9
172684 | Pane di segale | cereali | pane nero | 1 fetta=32
168013 | Pane ai cereali | cereali | pane multicereali; pane ai semi | 1 fetta=26
174913 | Pane casereccio | cereali | baguette; ciabatta; pane pugliese; pane toscano; pane di altamura; pane di semola; pane comune | 1 fetta=29
175031 | Panino (solo pane) | cereali | rosetta; michetta | 1 panino=57
169738 | Pasta integrale (cruda) | cereali | |
168910 | Pasta integrale cotta | cereali | |
169727 | Pasta fresca all'uovo (cruda) | cereali | maltagliati |
169755 | Tagliatelle all'uovo (crude) | cereali | tagliatelle |
174648 | Corn flakes | cereali | cereali; cereali da colazione; cornflakes; fiocchi di mais | 1 tazza=28
170247 | Popcorn | cereali | pop corn | 1 tazza=11
169677 | Patatine in busta | cereali | patatine in sacchetto; chips | 1 bustina=25
2708374 | Polenta cotta | cereali | |
172409 | Anatra arrosto | carne | anatra |
171510 | Petto d'anatra | carne | petto d'anatra affumicato; anatra affumicata |
174346 | Coniglio in umido | carne | coniglio |
175085 | Cervo arrosto | carne | cervo; carne di cervo; capriolo |
175298 | Cinghiale arrosto | carne | cinghiale |
175087 | Carne di cavallo | carne | cavallo; bistecca di cavallo |
171450 | Pollo arrosto con la pelle | carne | pollo arrosto; pollo allo spiedo; galletto |
173630 | Ali di pollo | carne | alette di pollo; alette | 1 ala=34
172112 | Crocchette di pollo | carne | nuggets; nuggets di pollo; bocconcini di pollo | 1 crocchetta=20
173819 | Cotoletta impanata | carne | cotoletta; cotoletta alla milanese; cotoletta di pollo; cotoletta di vitello; cotoletta di maiale; milanese |
2706467 | Polpette al sugo | carne | polpette; polpette di carne; polpette di manzo | 1 polpetta=43
169178 | Costine di maiale | carne | costine; puntine; puntine di maiale; ribs |
171631 | Salsiccia (cruda) | carne | | 1 salsiccia=101
174586 | Salsiccia cotta | carne | | 1 salsiccia=87
171816 | Carpaccio di manzo | carne | carpaccio; tartare; tartare di manzo; battuta di manzo |
171790 | Macinato di manzo 5% grassi (crudo) | carne | macinato magro; macinato di manzo magro; carne trita magra |
2705879 | Prosciutto crudo | salumi | crudo; crudo di parma; prosciutto di parma; prosciutto di san daniele; san daniele | 1 fetta=9.2
174573 | Mortadella | salumi | | 1 fetta=15
168277 | Pancetta (cruda) | salumi | pancetta affumicata; pancetta dolce; pancetta a cubetti |
168322 | Bacon cotto | salumi | bacon croccante; pancetta croccante | 1 fetta=11.5
168269 | Guanciale | salumi | |
167811 | Lardo | salumi | lardo di colonnata |
172968 | Wurstel | salumi | | 1 wurstel=52
172941 | Fesa di tacchino affettata | salumi | | 1 fetta=16
174249 | Polpo cotto | pesce | polipo; piovra |
172010 | Seppie cotte | pesce | seppie; seppioline |
174205 | Granchio cotto | pesce | granchio |
171975 | Vongole cotte (sgusciate) | pesce | vongole; vongole veraci |
171985 | Salmone affumicato | pesce | |
174197 | Sogliola cotta | pesce | sogliola; platessa; filetto di platessa; filetto di sogliola | 1 filetto=127
174241 | Orata cotta | pesce | orata; pagro; sarago |
172006 | Trancio di tonno cotto | pesce | bistecca di tonno; tonno scottato; tonno alla piastra |
171973 | Surimi | pesce | bastoncini di surimi |
2706334 | Calamari fritti | pesce | fritto di calamari; anelli di calamari fritti; frittura di calamari; frittura di pesce; fritto misto; fritto misto di pesce |
174195 | Bastoncini di pesce | pesce | bastoncini di merluzzo | 1 bastoncino=28
173423 | Uovo fritto | uova | uovo al tegamino; uova al tegamino; uovo all'occhio di bue; occhio di bue | 1 uovo=46
172187 | Uova strapazzate | uova | | 1 uovo=61
172185 | Frittata | uova | omelette; omelet; frittata di uova |
175203 | Fagioli cannellini cotti | legumi | cannellini; fagioli bianchi; fagioli bianchi di spagna |
173753 | Fave cotte | legumi | fave |
172424 | Lupini | legumi | lupini in salamoia |
172455 | Falafel | legumi | | 1 falafel=17
174272 | Tempeh | legumi | |
170382 | Cime di rapa cotte | verdura | cime di rapa; friarielli; broccoletti; rapini |
170401 | Bietole cotte | verdura | bietole; bieta; erbette; coste |
168564 | Radicchio | verdura | radicchio rosso; trevigiana |
2709822 | Insalata mista | verdura | insalatona; insalata verde; misticanza |
169248 | Lattuga iceberg | verdura | iceberg; insalata iceberg |
168426 | Porri cotti | verdura | porri; porro |
169276 | Ravanelli | verdura | rapanelli | 1 ravanello=4.5
169238 | Cavolo nero cotto | verdura | cavolo nero |
170389 | Verza cotta | verdura | verza; cavolo verza |
2709941 | Funghi trifolati | verdura | funghi saltati; funghi porcini; porcini |
168567 | Pomodori secchi | verdura | |
169384 | Pomodori secchi sott'olio | verdura | |
169992 | Cicoria | verdura | catalogna; puntarelle |
2710028 | Verdure miste cotte | verdura | verdure miste; verdure grigliate; verdure al forno; verdure saltate; contorno di verdure; ratatouille |
168555 | Purè di patate | verdura | purè; purea di patate; purea; patate schiacciate |
170698 | Patatine fritte | verdura | patate fritte | 1 porzione=117
2709406 | Patate arrosto | verdura | | 1 porzione=170
169379 | Sottaceti | verdura | cetriolini sottaceto; cetrioli sottaceto; cetriolini; giardiniera |
169279 | Crauti | verdura | |
169928 | Pesca | frutta | | 1 pesca=150
169914 | Nettarina | frutta | pesca noce | 1 nettarina=142
168195 | Clementina | frutta | mandarancio; mandaranci | 1 clementina=74
169105 | Mandarino | frutta | | 1 mandarino=88
169941 | Cachi | frutta | kaki | 1 cachi=168
169910 | Mango | frutta | | 1 mango=336
167755 | Lamponi | frutta | |
173946 | More | frutta | |
2709271 | Frutti di bosco | frutta | misto frutti di bosco |
174673 | Pompelmo | frutta | | 1 pompelmo=246
173021 | Fichi freschi | frutta | | 1 fico=50
170190 | Castagne arrosto | frutta | castagne; caldarroste; marroni | 1 castagna=8.4
168165 | Uvetta | frutta | uva passa; uva sultanina |
168162 | Prugne secche | frutta | | 1 prugna secca=9.5
173941 | Albicocche secche | frutta | | 1 albicocca secca=7
170169 | Cocco | frutta | |
2709287 | Macedonia | frutta | macedonia di frutta; insalata di frutta | 1 porzione=150
170591 | Pinoli | frutta secca | | 1 cucchiaio=8.6
170182 | Noci pecan | frutta secca | pecan |
170585 | Frutta secca mista | frutta secca | frutta secca; mix di frutta secca; misto frutta secca |
170843 | Fontina | latticini | |
171251 | Emmental | latticini | emmenthal; emmentaler; groviera; gruviera; gruyere; formaggio svizzero | 1 fetta=28
172177 | Brie | latticini | camembert |
173418 | Formaggio spalmabile | latticini | philadelphia; formaggio cremoso; crema di formaggio | 1 cucchiaio=14.5
169079 | Formaggio spalmabile light | latticini | philadelphia light |
170846 | Scamorza | latticini | scamorza affumicata; provola; provola affumicata |
171249 | Formaggio stagionato (pecorino) | latticini | pecorino; pecorino romano; pecorino sardo; pecorino toscano |
171285 | Yogurt alla frutta | latticini | yogurt alla fragola; yogurt alla pesca; yogurt ai frutti di bosco | 1 vasetto=125
170905 | Yogurt greco alla frutta | latticini | yogurt greco alla fragola; yogurt greco ai frutti di bosco | 1 vasetto=150
175218 | Latte di soia | bevande | bevanda di soia; bevanda alla soia |
2705412 | Latte d'avena | bevande | bevanda all'avena |
171942 | Latte di riso | bevande | bevanda di riso |
168809 | Gelato al cioccolato | dolci | |
2705636 | Gelato artigianale alla crema | dolci | gelato artigianale; gelato alla crema; gelato al pistacchio; gelato alla nocciola |
168778 | Budino al cioccolato | dolci | budino; budino alla vaniglia | 1 vasetto=108
2710320 | Ghiacciolo | dolci | | 1 ghiacciolo=50
2709314 | Sorbetto | dolci | sorbetto al limone; granita |
2705702 | Tiramisù | dolci | |
2707861 | Cheesecake | dolci | cheese cake |
172697 | Torta al cioccolato | dolci | sacher; torta tenerina; torta caprese |
172713 | Brownie | dolci | brownies | 1 brownie=56
175012 | Torta di mele | dolci | crostata di mele; apple pie |
175032 | Strudel di mele | dolci | strudel | 1 fetta=71
172765 | Muffin | dolci | muffins; muffin al cioccolato; muffin ai mirtilli |
175009 | Pancake | dolci | pancakes | 1 pancake=38
2708342 | Crêpe | dolci | crespella; crepes | 1 crêpe=65
168000 | Crema di nocciole (tipo Nutella) | dolci | nutella; crema spalmabile; crema di cacao | 1 cucchiaio=18.5; 1 cucchiaino=6.2
167587 | Cioccolato al latte | dolci | cioccolatini; praline |
167571 | Cioccolato bianco | dolci | |
169060 | Torrone | dolci | torrone alle mandorle; torrone alle nocciole; torroncino | 1 pezzo=14
170160 | Marzapane | dolci | pasta di mandorle; pasta reale |
172757 | Bombolone alla crema | dolci | bombolone; krapfen | 1 bombolone=85
167534 | Bignè alla crema | dolci | bignè; pasticcini; eclair; profiterole |
172821 | Savoiardi | dolci | pavesini | 1 savoiardo=11
2707902 | Cantucci | dolci | cantuccini; biscotti alle mandorle |
172716 | Biscotti con gocce di cioccolato | dolci | biscotti al cioccolato; gocciole; cookies; cookie | 1 biscotto=14
167542 | Barretta ai cereali | dolci | barretta di muesli; barretta di frutta secca | 1 barretta=21
173158 | Barretta proteica | dolci | | 1 barretta=53
168833 | Zucchero di canna | dolci | zucchero integrale | 1 cucchiaino=4.6
169661 | Sciroppo d'acero | dolci | | 1 cucchiaio=20
167990 | Caramelle | dolci | caramelle dure | 1 caramella=6
167989 | Caramelle gommose | dolci | orsetti gommosi |
2706370 | Ragù di carne | condimenti | ragù; ragù alla bolognese; ragù di manzo; sugo di carne |
2706419 | Ragù di selvaggina | condimenti | ragù di cinghiale; ragù di capriolo; ragù di cervo |
171009 | Maionese | condimenti | | 1 cucchiaio=13.8; 1 cucchiaino=4.6
168556 | Ketchup | condimenti | | 1 cucchiaio=17; 1 bustina=9
172234 | Senape | condimenti | | 1 cucchiaino=5
172241 | Aceto balsamico | condimenti | balsamico; aceto balsamico di modena | 1 cucchiaio=16
172240 | Aceto | condimenti | aceto di vino; aceto di mele; aceto bianco; aceto rosso | 1 cucchiaio=14.9
174277 | Salsa di soia | condimenti | | 1 cucchiaio=16
174525 | Besciamella | condimenti | |
170189 | Tahina | condimenti | tahini; salsa tahina | 1 cucchiaio=15
2709307 | Guacamole | condimenti | | 1 cucchiaio=15
169096 | Olive verdi | condimenti | olive verdi in salamoia | 1 oliva=2.7
168746 | Birra | bevande | birra bionda; birra chiara; birra rossa; birretta | 1 birra=330; 1 birra piccola=200; 1 lattina=330; 1 bottiglia=330; 1 bicchiere=200
173185 | Vino | bevande | vino rosso; vino bianco; vino rosato; rosato; lambrusco | 1 bicchiere=125
2710687 | Prosecco | bevande | spumante; champagne; franciacorta; bollicine | 1 bicchiere=125
2710626 | Cocktail | bevande | spritz; aperol spritz; campari spritz; mojito; drink | 1 cocktail=225
2710633 | Gin tonic | bevande | | 1 gin tonic=225
2710623 | Liquore | bevande | amaro; limoncello; sambuca; amaretto; mirto | 1 liquore=40
174815 | Superalcolico | bevande | vodka; rum; whisky; whiskey; grappa; gin; tequila; cognac | 1 superalcolico=40
2710375 | Caffè americano | bevande | americano; caffè lungo; caffè filtro | 1 tazza=240
2710382 | Caffè macchiato | bevande | macchiato | 1 macchiato=40; 1 tazzina=40
2710386 | Caffellatte | bevande | caffè latte; caffelatte; latte macchiato | 1 tazza=240
173227 | Tè (senza zucchero) | bevande | the; tè verde; tè nero; tisana; camomilla; infuso | 1 tazza=240; 1 tè=240
2710527 | Tè freddo zuccherato | bevande | tè freddo; estathé; tè alla pesca; tè al limone | 1 bicchiere=200; 1 lattina=330; 1 bottiglia=500
167771 | Succo di mela | bevande | | 1 bicchiere=200
168185 | Succo di pesca | bevande | nettare di pesca; succo di frutta | 1 bicchiere=200
169940 | Succo di pera | bevande | nettare di pera | 1 bicchiere=200
171704 | Succo di albicocca | bevande | nettare di albicocca | 1 bicchiere=200
168187 | Succo di ananas | bevande | | 1 bicchiere=200
2710542 | Cola zero | bevande | cola light | 1 lattina=330; 1 bicchiere=200
174854 | Aranciata | bevande | fanta; sprite; gassosa; chinotto; limonata; bibita | 1 lattina=330; 1 bicchiere=200
173210 | Energy drink | bevande | red bull; redbull; monster | 1 lattina=250
173180 | Proteine in polvere (whey) | latticini | whey; proteine; proteine del siero del latte | 1 misurino=30
2708750 | Lasagne al forno | piatti | lasagne; lasagne alla bolognese; lasagne al ragù; pasta al forno |
2708722 | Gnocchi di patate | piatti | gnocchi |
2708763 | Ravioli di carne | piatti | agnolotti; agnolotti del plin; plin; ravioli al brasato |
2708767 | Ravioli ricotta e spinaci | piatti | ravioli di ricotta; ravioli di formaggio; ravioli di magro |
2708790 | Tortellini di carne | piatti | tortellini; cappelletti |
2708795 | Cannelloni ricotta e spinaci | piatti | cannelloni |
2710114 | Minestrone | piatti | zuppa di verdure; minestra di verdure; minestra; passato di verdure; vellutata di verdure |
2707453 | Zuppa di legumi | piatti | zuppa di fagioli; zuppa di lenticchie; zuppa di ceci; minestra di legumi |
2710050 | Parmigiana di melanzane | piatti | parmigiana |
2706962 | Kebab | piatti | kebab nel panino; panino kebab; piadina kebab; doner kebab |
2706920 | Hamburger col panino | piatti | panino hamburger; burger |
2706888 | Cheeseburger | piatti | | 1 cheeseburger=165
2707056 | Hot dog | piatti | | 1 hot dog=102
2708615 | Pizza margherita | piatti | pizza; margherita; pizza al trancio; trancio di pizza; pizza al taglio; pizza napoletana | 1 pizza=350
2708639 | Pizza al salame | piatti | pizza diavola; pizza alla diavola; diavola; pizza al salame piccante | 1 pizza=350
2708663 | Pizza prosciutto e funghi | piatti | pizza capricciosa; capricciosa; pizza quattro stagioni; pizza al prosciutto | 1 pizza=350
2708629 | Pizza alle verdure | piatti | pizza vegetariana; pizza ortolana | 1 pizza=350
2708622 | Pizza quattro formaggi | piatti | pizza ai quattro formaggi | 1 pizza=350
2708685 | Calzone | piatti | calzone al prosciutto |
2709071 | Arancino | piatti | arancina; supplì |
2706499 | Polpettone | carne | |
2707132 | Brodo | piatti | brodo vegetale; brodo di carne; brodo di pollo | 1 tazza=240
2706965 | Toast prosciutto e formaggio | piatti | toast; toast farcito | 1 toast=135
2708963 | Sushi | piatti | uramaki; hosomaki; futomaki; nigiri; maki | 1 pezzo=30; 1 uramaki=30
2708700 | Involtini primavera | piatti | | 1 involtino=64
2708952 | Riso alla cantonese | piatti | riso cantonese |
2706797 | Pollo alle mandorle | piatti | |
2706437 | Pollo al curry | piatti | |
2709153 | Ramen | piatti | |
"""


def tabella(*files):
    """{code: (description, {nutrient number: amount})} from the USDA files."""
    out = {}
    for f in files:
        with open(f, encoding='utf-8') as fh:
            doc = json.load(fh)
        for x in doc[next(iter(doc))]:
            out[x['fdcId']] = (x['description'], {str(n['nutrient']['number']): n['amount'] for n in x.get('foodNutrients', []) if 'amount' in n})
    return out


def main():
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    t, righe = tabella(*sys.argv[1:3]), []
    for r in ELENCO.strip().split('\n'):
        cod, nome, cat, alias, por = [c.strip() for c in (r + ' ').split('|')]
        en, n = t[int(cod)]
        val = {k: round(n[str(num)], 4) for k, num in CHIAVI.items() if str(num) in n}
        val = {k: int(v) if v == int(v) else v for k, v in val.items()}
        porz = [[p.rsplit('=', 1)[0].strip(), float(p.rsplit('=', 1)[1])] for p in por.split(';') if p.strip()]
        righe.append({'id': 'usda:' + cod, 'name': nome, 'cat': cat, 'alias': [a.strip() for a in alias.split(';') if a.strip()], 'en': en, 'n': val, 'por': porz})
        print('%-8s %-34s %5s kcal  P %-5s C %-5s G %-5s %s' % (cod, nome, val['kcal'], val['prot'], val['carb'], val['fat'], en[:95]))
    out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'web', 'foods-it.js')
    with open(out, 'w', encoding='utf-8') as fh:
        fh.write("'use strict';\n// Generated by tools/foods-it.py: do not edit by hand. Italian foods that are not in foods.json, values per 100 g from\n"
                 "// USDA FoodData Central: the number after «usda:» is the code on fdc.nal.usda.gov, «en» the original name.\n"
                 'var FOODS_IT = [\n' + ',\n'.join(json.dumps(x, ensure_ascii=False, separators=(',', ':')) for x in righe) +
                 "\n];\nif (typeof module !== 'undefined' && module.exports) module.exports = FOODS_IT;\n")
    print(len(righe), 'alimenti')


if __name__ == '__main__':
    main()
