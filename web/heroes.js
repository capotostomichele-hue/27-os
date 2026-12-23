

(function (root) {
  'use strict';
  var HEROES = {
  chapters: [
    {
      n: 1, id: 'sisifo', name: 'Sisifo', full: 'Sisifo',
      art: 'art/sisifo.jpg', pos: '60% 0%', icon: 'cap-sisifo',
      episode: {
        text: 'Ade, libro XI dell\'Odissea. Odisseo lo vede. Sisifo spinge un macigno enorme verso la cima di un colle, puntando mani e piedi. Quando sta per superare la vetta, il peso lo rovescia e la pietra spietata rotola di nuovo giù, fino alla pianura. Lui non discute. Torna sotto, si tende, spinge ancora. Il sudore gli cola dalle membra, la polvere gli si alza dalla testa. Più di venticinque secoli dopo, nel 1942, Albert Camus si ferma sul momento che tutti saltano: la discesa. Per lui, mentre Sisifo torna a riprendere il masso, sa bene che cosa lo aspetta, e proprio per questo è più forte della pietra. Anche oggi il masso tornerà giù. E anche oggi tu torni a spingerlo.',
        sources: []
      },
      stories: [
        { text: 'Nell\'Odissea (XI, 593-600) Odisseo scende tra i morti e vede Sisifo. Spinge il macigno con mani e piedi, ma la pietra gli sfugge proprio sotto la vetta e rotola fino alla pianura. Lui ricomincia, mentre il sudore gli cola dalle membra e la polvere gli sale dalla testa.',
          source: 'https://www.perseus.tufts.edu/hopper/text?doc=Perseus:text:1999.01.0136:book=11:card=568' },
        { text: 'Pausania (Periegesi della Grecia, II 5,1) racconta che Sisifo sapeva chi aveva rapito Egina, figlia del fiume Asopo: era Zeus. Lo rivelò solo in cambio di una sorgente sull\'Acrocorinto. Ai tempi di Pausania, dietro il tempio di Afrodite in cima all\'Acrocorinto, i Corinzi indicavano ancora quella fonte come il dono di Asopo a Sisifo.',
          source: 'https://www.theoi.com/Text/Pausanias2A.html' },
        { text: 'Secondo Igino (Fabulae 201), Autolico, ladro abilissimo, rubava di continuo il bestiame di Sisifo: la mandria di Autolico cresceva, quella di Sisifo calava. Sisifo non si arrese: incise un segno sugli zoccoli dei suoi animali. Quando Autolico rubò di nuovo, Sisifo riconobbe i capi dagli zoccoli e se li riprese.',
          source: 'https://www.theoi.com/Text/HyginusFabulae5.html' },
        { text: 'Il mitografo Ferecide di Atene, riassunto negli antichi commenti all\'Iliade (VI 153), racconta che Sisifo incatenò Thanatos, la Morte, finché Ares la liberò. Prima di morire ordinò alla moglie Merope di non celebrargli i riti funebri. Così ottenne dall\'Ade il permesso di tornare a rimproverarla, e restò a Corinto fino alla vecchiaia.',
          source: 'https://en.wikipedia.org/wiki/Sisyphus' },
        { text: 'Nelle Metamorfosi (X, 40-44) Ovidio racconta Orfeo che canta nell\'Ade per riavere Euridice. Le ombre piangono, Tantalo smette di inseguire l\'acqua che gli sfugge, la ruota di Issione si ferma. E Sisifo si siede sul suo macigno. Per fermarlo è servito un canto capace di commuovere gli dei degli inferi.',
          source: 'https://www.thelatinlibrary.com/ovid/ovid.met10.shtml' },
        { text: 'Albert Camus cominciò Il mito di Sisifo nel 1940, mentre la Francia crollava sotto l\'invasione tedesca e milioni di profughi fuggivano davanti all\'esercito. Gallimard lo pubblicò nel 1942, nella Parigi occupata. Nelle ultime righe del capitolo su Sisifo, Camus invita a pensarlo contento: la fatica verso la cima basta a riempirgli la vita.',
          source: 'https://en.wikipedia.org/wiki/The_Myth_of_Sisyphus' }
      ],
      quotes: [
        { it: 'E vidi anche Sisifo, che pativa pene atroci: reggeva con tutte e due le mani un macigno enorme.',
          original: 'καὶ μὴν Σίσυφον εἰσεῖδον κρατέρ᾽ ἄλγε᾽ ἔχοντα / λᾶαν βαστάζοντα πελώριον ἀμφοτέρῃσιν.',
          author: 'Omero', work: 'Odissea XI 593-594',
          source: 'https://www.perseus.tufts.edu/hopper/text?doc=Perseus:text:1999.01.0135:book=11:card=568' },
        { it: 'Ma lui di nuovo la spingeva, tendendosi tutto; il sudore gli colava dalle membra, e dal capo gli si levava la polvere.',
          original: 'αὐτὰρ ὅ γ᾽ ἂψ ὤσασκε τιταινόμενος, κατὰ δ᾽ ἱδρὼς / ἔρρεεν ἐκ μελέων, κονίη δ᾽ ἐκ κρατὸς ὀρώρει.',
          author: 'Omero', work: 'Odissea XI 599-600',
          source: 'https://www.perseus.tufts.edu/hopper/text?doc=Perseus:text:1999.01.0135:book=11:card=568' },
        { it: 'O rincorri o spingi, Sisifo, il macigno destinato a ricadere.',
          original: 'aut petis aut urges rediturum, Sisyphe, saxum;',
          author: 'Ovidio', work: 'Metamorfosi IV 460',
          source: 'https://www.perseus.tufts.edu/hopper/text?doc=Perseus:text:1999.02.0029:book=4:card=416' },
        { it: 'E tu, Sisifo, ti sedesti sul tuo macigno.',
          original: 'inque tuo sedisti, Sisyphe, saxo.',
          author: 'Ovidio', work: 'Metamorfosi X 44',
          source: 'https://www.thelatinlibrary.com/ovid/ovid.met10.shtml' },
        { it: 'Questo è spingere a fatica su per il monte un sasso che dalla cima rotola di nuovo giù e corre alla pianura.',
          original: 'hoc est adverso nixantem trudere monte / saxum, quod tamen e summo iam vertice rusum / volvitur et plani raptim petit aequora campi.',
          author: 'Lucrezio', work: 'De rerum natura III 1000-1002',
          source: 'https://www.thelatinlibrary.com/lucretius/lucretius3.shtml' }
      ]
    },
    {
      n: 2, id: 'achille', name: 'Achille', full: 'Achille',
      art: 'art/achille.jpg', pos: '80% 50%', icon: 'cap-achille',
      episode: {
        text: 'Iliade, libro XVIII. Antiloco arriva di corsa: Patroclo è morto, si combatte attorno al suo corpo nudo, ed Ettore ha preso le sue armi. Achille si getta nella polvere, se la sparge sul capo, si strappa i capelli. Teti gli ricorda il prezzo: subito dopo Ettore toccherà a lui. Lo sa già. Sua madre gli ha predetto due destini: una vita lunga e senza gloria, oppure una gloria che non muore e nessun ritorno a casa. Risponde: «Che io muoia subito». Ammette di essere stato un peso inutile per la terra, seduto accanto alle navi mentre i compagni cadevano, e maledice la rabbia che ce l\'ha tenuto. Poi chiude la questione: accetterà la morte quando Zeus vorrà, ma adesso va a cercare Ettore. Teti lo ferma: le sue armi le ha Ettore, aspetti l\'alba e le armi nuove di Efesto. Ma la lotta per il corpo di Patroclo non aspetta. Iris gli dice di presentarsi al fossato così com\'è. Non ha corazza né lancia. Atena gli getta l\'egida sulle spalle e gli accende una fiamma sopra la testa. Lui va al fossato, si ferma lì e grida. Atena grida con lui. Tre volte. Tre volte Troiani e alleati sbandano, e dodici dei loro migliori muoiono fra i propri carri e le proprie lance. Non ha colpito nessuno. È bastata la voce.',
        sources: []
      },
      stories: [
        { text: 'Da bambino Achille stava nella dimora di Filira, la madre del centauro Chirone. Cominciò a sei anni e non smise più: uccideva leoni e cinghiali con un giavellotto dalla punta corta e ne portava i corpi ancora ansimanti a Chirone. Artemide e Atena lo guardavano stupite: prendeva i cervi correndo, senza cani né reti.',
          source: 'Pindaro, Nemea III 43-52, https://www.perseus.tufts.edu/hopper/text?doc=Perseus:text:1999.01.0162:book=N.:poem=3' },
        { text: 'Chirone non crebbe Achille col latte. Lo nutrì di interiora di leone e di cinghiale e di midollo d\'orso. Gli diede anche il nome: prima il bambino si chiamava Ligirone. Secondo Apollodoro, lo chiamò Achille perché non aveva mai attaccato le labbra al seno.',
          source: 'Apollodoro, Biblioteca III 13, 6, https://www.perseus.tufts.edu/hopper/text?doc=Perseus:text:1999.01.0022:text=Library:book=3:chapter=13:section=6' },
        { text: 'La mattina della battaglia tutti gli dicono di mangiare, Odisseo per primo, poi gli anziani degli Achei. Achille rifiuta: niente cibo né acqua finché Patroclo giace squarciato nella sua tenda. Resisterà digiuno fino al tramonto. Zeus lo vede e manda Atena a stillargli nel petto nettare e ambrosia, perché la fame non gli arrivi alle ginocchia.',
          source: 'Iliade XIX 205-214, 303-308, 340-354, https://scaife.perseus.org/reader/urn:cts:greekLit:tlg0012.tlg001.perseus-grc2:19.205-19.214/' },
        { text: 'Il fiume Scamandro si solleva contro Achille: onde che lo colpiscono sullo scudo, il fondo che gli sfugge sotto i piedi. Lui si aggrappa a un olmo, che crolla con tutta la riva. Esce dai gorghi e corre, il fiume lo insegue. Ogni volta che si ferma per affrontarlo, l\'onda gli si abbatte sulle spalle. Alla fine guarda il cielo e grida a Zeus: morire così, come un ragazzo porcaro travolto da un torrente.',
          source: 'Iliade XXI 233-283, https://scaife.perseus.org/reader/urn:cts:greekLit:tlg0012.tlg001.perseus-grc2:21.233-21.283/' },
        { text: 'Ettore fugge ed Achille lo insegue sotto le mura di Troia. Omero precisa che non corrono per un premio di gara, una vittima o una pelle di bue: corrono per la vita di Ettore. Fanno tre volte il giro della città, mentre tutti gli dèi guardano.',
          source: 'Iliade XXII 136-166, https://scaife.perseus.org/reader/urn:cts:greekLit:tlg0012.tlg001.perseus-grc2:22.136-22.166/' },
        { text: 'Di notte il vecchio Priamo entra nella tenda di Achille e bacia le mani che gli hanno ucciso tanti figli. Piangono insieme: uno per Ettore, l\'altro per suo padre e per Patroclo. Achille gli restituisce il corpo e ferma la guerra per undici giorni, come Priamo ha chiesto.',
          source: 'Iliade XXIV 477-512, 580-590, 656-670, https://scaife.perseus.org/reader/urn:cts:greekLit:tlg0012.tlg001.perseus-grc2:24.477-24.512/' }
      ],
      quotes: [
        { it: 'Se resto qui a combattere attorno alla città dei Troiani, perduto è il mio ritorno, ma la mia gloria sarà imperitura; se invece torno a casa, nella mia terra, perduta è la nobile gloria, ma avrò vita lunga.',
          original: 'εἰ μέν κʼ αὖθι μένων Τρώων πόλιν ἀμφιμάχωμαι, / ὤλετο μέν μοι νόστος, ἀτὰρ κλέος ἄφθιτον ἔσται· / εἰ δέ κεν οἴκαδʼ ἵκωμι φίλην ἐς πατρίδα γαῖαν, / ὤλετό μοι κλέος ἐσθλόν, ἐπὶ δηρὸν δέ μοι αἰὼν / ἔσσεται',
          author: 'Omero', work: 'Iliade IX 412-416',
          source: 'https://scaife.perseus.org/reader/urn:cts:greekLit:tlg0012.tlg001.perseus-grc2:9.410-9.416/' },
        { it: 'Mi è odioso come le porte dell\'Ade l\'uomo che nasconde una cosa nel cuore e ne dice un\'altra.',
          original: 'ἐχθρὸς γάρ μοι κεῖνος ὁμῶς Ἀΐδαο πύλῃσιν / ὅς χʼ ἕτερον μὲν κεύθῃ ἐνὶ φρεσίν, ἄλλο δὲ εἴπῃ.',
          author: 'Omero', work: 'Iliade IX 312-313',
          source: 'https://scaife.perseus.org/reader/urn:cts:greekLit:tlg0012.tlg001.perseus-grc2:9.312-9.313/' },
        { it: 'Ma il passato lasciamolo stare, per quanto ci addolori, domando nel petto il cuore, perché bisogna. Ora vado a cercare l\'assassino della persona che amavo, Ettore. La mia morte la accetterò quando Zeus vorrà compierla, e gli altri dèi immortali.',
          original: 'ἀλλὰ τὰ μὲν προτετύχθαι ἐάσομεν ἀχνύμενοί περ, / θυμὸν ἐνὶ στήθεσσι φίλον δαμάσαντες ἀνάγκῃ· / νῦν δʼ εἶμʼ ὄφρα φίλης κεφαλῆς ὀλετῆρα κιχείω / Ἕκτορα· κῆρα δʼ ἐγὼ τότε δέξομαι ὁππότε κεν δὴ / Ζεὺς ἐθέλῃ τελέσαι ἠδʼ ἀθάνατοι θεοὶ ἄλλοι.',
          author: 'Omero', work: 'Iliade XVIII 112-116',
          source: 'https://scaife.perseus.org/reader/urn:cts:greekLit:tlg0012.tlg001.perseus-grc2:18.112-18.116/' },
        { it: 'Così anch\'io, se mi è toccato un destino uguale, giacerò quando sarò morto. Ma adesso, che io conquisti nobile gloria.',
          original: 'ὣς καὶ ἐγών, εἰ δή μοι ὁμοίη μοῖρα τέτυκται, / κείσομʼ ἐπεί κε θάνω· νῦν δὲ κλέος ἐσθλὸν ἀροίμην',
          author: 'Omero', work: 'Iliade XVIII 120-121',
          source: 'https://scaife.perseus.org/reader/urn:cts:greekLit:tlg0012.tlg001.perseus-grc2:18.120-18.121/' },
        { it: 'Lo vedi come sono anch\'io, bello e grande? [...] Eppure anche su di me pendono la morte e il destino potente: verrà un\'alba, o una sera, o un mezzogiorno, in cui qualcuno in battaglia toglierà la vita anche a me.',
          original: 'οὐχ ὁράᾳς οἷος καὶ ἐγὼ καλός τε μέγας τε; / [...] ἀλλʼ ἔπι τοι καὶ ἐμοὶ θάνατος καὶ μοῖρα κραταιή· / ἔσσεται ἢ ἠὼς ἢ δείλη ἢ μέσον ἦμαρ / ὁππότε τις καὶ ἐμεῖο Ἄρῃ ἐκ θυμὸν ἕληται',
          author: 'Omero', work: 'Iliade XXI 108, 110-112',
          source: 'https://scaife.perseus.org/reader/urn:cts:greekLit:tlg0012.tlg001.perseus-grc2:21.106-21.113/' },
        { it: 'Ma su, siediti sul seggio. I dolori lasciamoli giacere nel cuore, per quanto ci affliggano: il pianto gelido non porta a nulla.',
          original: 'ἀλλʼ ἄγε δὴ κατʼ ἄρʼ ἕζευ ἐπὶ θρόνου, ἄλγεα δʼ ἔμπης / ἐν θυμῷ κατακεῖσθαι ἐάσομεν ἀχνύμενοί περ· / οὐ γάρ τις πρῆξις πέλεται κρυεροῖο γόοιο·',
          author: 'Omero', work: 'Iliade XXIV 522-524',
          source: 'https://scaife.perseus.org/reader/urn:cts:greekLit:tlg0012.tlg001.perseus-grc2:24.518-24.526/' },
        { it: 'Preferirei essere un bracciante sulla terra, a servizio di un altro, di un uomo povero e senza podere, piuttosto che regnare su tutti i morti consunti.',
          original: 'βουλοίμην κʼ ἐπάρουρος ἐὼν θητευέμεν ἄλλῳ, / ἀνδρὶ παρʼ ἀκλήρῳ, ᾧ μὴ βίοτος πολὺς εἴη, / ἢ πᾶσιν νεκύεσσι καταφθιμένοισιν ἀνάσσειν.',
          author: 'Omero', work: 'Odissea XI 489-491',
          source: 'https://scaife.perseus.org/reader/urn:cts:greekLit:tlg0012.tlg002.perseus-grc2:11.487-11.491/' }
      ]
    },
    {
      n: 3, id: 'ercole', name: 'Ercole', full: 'Ercole',
      art: 'art/ercole.jpg', pos: '50% 40%', icon: 'cap-ercole',
      episode: {
        text: 'Delfi gli promette l\'immortalità, ma solo alla fine. Prima deve servire per dodici anni Euristeo e compiere dieci fatiche. Nell\'Odissea la sua ombra lo dirà chiaro: un uomo molto peggiore di lui. La prima fatica è il leone di Nemea. Le frecce non lo scalfiscono. Eracle lo insegue fino a una grotta con due ingressi: ne sbarra uno, entra dall\'altro e lo strozza a mani nude. Poi l\'Idra: per ogni testa schiacciata con la clava ne rinascono due, finché Iolao non brucia i monconi. Euristeo gli toglie due fatiche dal conto. L\'Idra non vale, perché ha avuto aiuto. Le stalle di Augia nemmeno, perché fatte a pagamento. Dieci diventano dodici. Eracle non tratta. Torna in strada e ne fa altre due. Oggi il tuo leone ti aspetta: niente scorciatoie, entra dall\'altra parte.',
        sources: [
          'Apollodoro, Biblioteca 2.4.12, 2.5.1-2, 2.5.5, 2.5.11',
          'Omero, Odissea XI 621-622'
        ]
      },
      stories: [
        { text: 'Prima del leone di Nemea, a Cleone, Eracle disse al bracciante Molorco: aspetta trenta giorni. Se torno, sacrifica a Zeus Salvatore. Se no, sacrifica a me come a un eroe. Il trentesimo giorno Molorco stava già per sacrificargli come a un morto. Eracle arrivò vivo, sacrificò a Zeus Salvatore e portò il leone a Micene.',
          source: 'Apollodoro 2.5.1' },
        { text: 'L\'Idra aveva nove teste, una immortale. Per ogni testa che Eracle schiacciava con la clava ne rinascevano due. Un granchio gigante gli morse il piede: lo uccise e andò avanti. Iolao bruciò i monconi, la testa immortale finì sepolta sotto una roccia. Euristeo non contò la fatica: aveva avuto aiuto.',
          source: 'Apollodoro 2.5.2' },
        { text: 'La cerva di Cerinea andava portata viva a Micene. Eracle non voleva né ucciderla né ferirla, quindi la inseguì per un anno intero. Quando la cerva, sfinita, stava per guadare il Ladone, la colpì con una freccia, la prese e se la caricò sulle spalle. Artemide lo fermò, lui diede la colpa a Euristeo e la portò viva a destinazione.',
          source: 'Apollodoro 2.5.3' },
        { text: 'Le stalle di Augia andavano ripulite in un solo giorno. Eracle non prese la pala: aprì una breccia nel recinto, deviò i fiumi Alfeo e Peneo e li fece passare dentro. Poi Augia negò il compenso pattuito, un decimo del bestiame, ed Euristeo non contò la fatica. Lavoro fatto, nessuna paga, nessun conto. Eracle passò alla successiva.',
          source: 'Apollodoro 2.5.5' },
        { text: 'Per avere le mele d\'oro, Eracle prese il cielo sulle spalle al posto di Atlante. Atlante tornò con tre mele e voleva lasciarlo lì sotto. Eracle, su consiglio di Prometeo, chiese di mettersi un cuscino sulla testa. Atlante riprese il cielo, ed Eracle se ne andò con le mele.',
          source: 'Apollodoro 2.5.11' },
        { text: 'Socrate riferiva un racconto del sofista Prodico. Eracle, mentre passava dall\'infanzia alla giovinezza, andò in un luogo solitario a decidere quale strada prendere. Gli apparvero due donne. Una gli promise la via più piacevole e più facile, senza fatica. L\'altra, la Virtù, gli disse che gli dèi non danno nulla di buono e bello senza fatica e impegno.',
          source: 'Senofonte, Memorabili 2.1.21-34, https://www.perseus.tufts.edu/hopper/text?doc=Perseus:text:1999.01.0208:book=2:chapter=1:section=21' }
      ],
      quotes: [
        { it: 'Gli dèi non danno agli uomini nulla di ciò che è buono e bello senza fatica e impegno.',
          original: 'τῶν γὰρ ὄντων ἀγαθῶν καὶ καλῶν οὐδὲν ἄνευ πόνου καὶ ἐπιμελείας θεοὶ διδόασιν ἀνθρώποις',
          author: 'Senofonte', work: 'Memorabili 2.1.28 (la Virtù a Eracle, dallo scritto di Prodico)',
          source: 'https://www.perseus.tufts.edu/hopper/text?doc=Perseus:text:1999.01.0207:book=2:chapter=1:section=28' },
        { it: 'Ero figlio di Zeus Cronide, eppure ebbi una pena senza misura. Fui sottomesso a un uomo molto peggiore di me, e lui mi imponeva fatiche durissime.',
          original: 'Ζηνὸς μὲν πάϊς ἦα Κρονίονος, αὐτὰρ ὀιζὺν / εἶχον ἀπειρεσίην· μάλα γὰρ πολὺ χείρονι φωτὶ / δεδμήμην, ὁ δέ μοι χαλεποὺς ἐπετέλλετ᾽ ἀέθλους.',
          author: 'Omero', work: 'Odissea XI 620-622',
          source: 'https://www.perseus.tufts.edu/hopper/text?doc=Perseus:text:1999.01.0135:book=11:card=601' },
        { it: 'Chi non sa tener testa alle sventure non saprebbe tener testa nemmeno all\'arma di un uomo. Sopporterò di vivere.',
          original: 'ταῖς συμφοραῖς γὰρ ὅστις οὐχ ὑφίσταται, / οὐδ᾽ ἀνδρὸς ἂν δύναιθ᾽ ὑποστῆναι βέλος. / ἐγκαρτερήσω βίοτον',
          author: 'Euripide', work: 'Eracle 1349-1351',
          source: 'https://www.perseus.tufts.edu/hopper/text?doc=Perseus:text:1999.01.0101:card=1340' },
        { it: 'Su, prima che il male si risvegli, anima mia dura, mettiti un morso d\'acciaio incastonato di pietra e trattieni il grido.',
          original: 'ἄγε νυν, πρὶν τήνδ᾽ ἀνακινῆσαι νόσον, ὦ ψυχὴ σκληρά, χάλυβος λιθοκόλλητον στόμιον παρέχουσ᾽, ἀνάπαυε βοήν',
          author: 'Sofocle', work: 'Trachinie 1259-1262 (le ultime parole di Eracle nel dramma)',
          source: 'https://cts.perseids.org/read/greekLit/tlg0011/tlg001/perseus-grc2/1259-1260' },
        { it: 'Troverà una via, o se la farà.',
          original: 'inveniet viam aut faciet.',
          author: 'Seneca', work: 'Hercules Furens 276 (Anfitrione)',
          source: 'https://en.wikiquote.org/wiki/Lucius_Annaeus_Seneca' },
        { it: 'Non c\'è una via comoda dalla terra alle stelle.',
          original: 'Non est ad astra mollis e terris via.',
          author: 'Seneca', work: 'Hercules Furens 437 (Megara a Lico)',
          source: 'https://www.theoi.com/Text/SenecaHerculesFurens.html' },
        { it: 'Il valore tende verso le stelle, la paura verso la morte.',
          original: 'uirtus in astra tendit, in mortem timor.',
          author: 'Seneca (attribuzione discussa)', work: 'Hercules Oetaeus 1971 (tragedia tramandata fra quelle di Seneca, paternità discussa)',
          source: 'https://www.thelatinlibrary.com/sen/sen.hercules.shtml' }
      ]
    },
    {
      n: 4, id: 'alessandro', name: 'Alessandro', full: 'Alessandro Magno',
      art: 'art/alessandro.jpg', pos: '52% 40%', icon: 'cap-alessandro',
      episode: {
        text: 'Gedrosia, 325 a.C. Di ritorno dall\'India, Alessandro porta l\'esercito attraverso il deserto. Si marcia soprattutto di notte, nella sabbia fonda. I soldati macellano muli e cavalli per mangiarli, poi dicono che sono morti di sete. Il re lo sa e finge di non vedere. Chi crolla resta indietro. Una notte un torrente in piena travolge il campo: annega gran parte delle donne e dei bambini al seguito e si porta via i bagagli del re. Alessandro, tormentato dalla sete, guida la colonna a piedi, come tutti. Alcuni fanti leggeri trovano un po\' d\'acqua ristagnata in un fosso poco profondo e gliela portano in un elmo. Lui li loda. Poi, davanti a tutti, la versa nella sabbia. Arriano scrive che l\'esercito si rianimò come se ognuno avesse bevuto quell\'acqua. E loda questo gesto come prova, se mai ce ne fu una, della sua resistenza e della sua capacità di comando. Non fu teatro, fu una regola: il capo non si prende ciò che manca ai suoi. E la colonna riprese a camminare.',
        sources: [
          'Arriano, Anabasi VI 25-26'
        ]
      },
      stories: [
        { text: 'Il tessalo Filonico offre a Filippo un cavallo per tredici talenti. L\'animale non si lascia montare da nessuno e Filippo ordina di portarlo via. Alessandro, ancora ragazzo, nota che il cavallo si spaventa della propria ombra. Lo gira verso il sole, lo calma e lo cavalca. Filippo piange di gioia e gli dice: cercati un regno alla tua altezza, la Macedonia è troppo piccola per te.',
          source: 'Plutarco, Vita di Alessandro 6, https://penelope.uchicago.edu/Thayer/E/Roman/Texts/Plutarch/Lives/Alexander*/3.html' },
        { text: 'Rocca Sogdiana, primavera del 327 a.C. Dall\'alto i difensori ridono: per prenderla servono soldati con le ali. Circa trecento volontari, esperti di arrampicata negli assedi, scalano di notte la parete più ripida, con piccoli picchetti da tenda in ferro e corde di lino. Una trentina precipitano: i corpi, persi nella neve, non si trovano più. All\'alba gli altri sventolano teli di lino dalla cima. I difensori si arrendono.',
          source: 'Arriano, Anabasi IV 18-19, https://en.wikisource.org/wiki/The_Anabasis_of_Alexander/Book_IV/Chapter_XIX' },
        { text: 'India, città dei Malli, inverno 326-325 a.C. La scala si spezza sotto i suoi uomini. Alessandro salta da solo dentro la cittadella e combatte con la schiena al muro. Lo raggiungono solo Peucesta, Leonnato e Abrea. Una freccia gli trapassa la corazza ed entra nel petto. Quando crolla, Peucesta lo copre con lo scudo sacro portato da Troia. Sopravvive.',
          source: 'Arriano, Anabasi VI 9-10, https://en.wikisource.org/wiki/The_Anabasis_of_Alexander/Book_VI/Chapter_X' },
        { text: 'Tiro, 332 a.C. La città sta su un\'isola e sembra imprendibile. Alessandro la assedia per sette mesi, con terrapieni gettati in mare, macchine da guerra e duecento triremi. A metà assedio parte perfino per una spedizione contro gli Arabi dell\'Antilibano, poi torna sotto le mura. Alla fine Tiro cade.',
          source: 'Plutarco, Vita di Alessandro 24-25, https://penelope.uchicago.edu/Thayer/E/Roman/Texts/Plutarch/Lives/Alexander*/4.html' },
        { text: 'Gaugamela, 331 a.C. Davanti c\'è l\'immenso esercito di Dario. Parmenione e i compagni più anziani gli consigliano di attaccare di notte, per nascondere nel buio il terrore della battaglia. Lui risponde: «Non rubo la vittoria». Il giorno dopo combatte in campo aperto e vince.',
          source: 'Plutarco, Vita di Alessandro 31-33, https://penelope.uchicago.edu/Thayer/E/Roman/Texts/Plutarch/Lives/Alexander*/4.html' },
        { text: 'Opi, 324 a.C. I veterani macedoni protestano contro il re e gli urlano di congedarli tutti. Lui risponde: chi ha ferite si spogli e le mostri, io mostrerò le mie. Sul davanti del corpo non ha una parte intatta: colpi di spada, frecce, proiettili di catapulta, pietre e bastoni.',
          source: 'Arriano, Anabasi VII 8-10, https://en.wikisource.org/wiki/The_Anabasis_of_Alexander/Book_VII/Chapter_X' }
      ],
      quotes: [
        { it: 'Per un uomo valoroso, io credo, le fatiche non hanno altro termine che le fatiche stesse, quelle che portano a belle imprese.',
          original: 'πέρας δὲ τῶν πόνων γενναίῳ μὲν ἀνδρὶ οὐδὲν δοκῶ ἔγωγε ὅτι μὴ αὐτοὺς τοὺς πόνους, ὅσοι αὐτῶν ἐς καλὰ ἔργα φέρουσιν.',
          author: 'Arriano', work: 'Anabasi V 26, 1 (discorso all\'Ifasi, 326 a.C.)',
          source: 'https://en.wikisource.org/wiki/The_Anabasis_of_Alexander/Book_V/Chapter_XXVI' },
        { it: 'Le belle imprese sono di chi fatica e rischia. Ed è dolce vivere con valore e morire lasciando una gloria immortale.',
          original: 'πονούντων τοι καὶ κινδυνευόντων τὰ καλὰ ἔργα, καὶ ζῆν τε ξὺν ἀρετῇ ἡδὺ καὶ ἀποθνήσκειν κλέος ἀθάνατον ὑπολειπομένους.',
          author: 'Arriano', work: 'Anabasi V 26, 4',
          source: 'https://en.wikisource.org/wiki/The_Anabasis_of_Alexander/Book_V/Chapter_XXVI' },
        { it: 'Vivere nel lusso è la cosa più da schiavi; faticare è la cosa più da re.',
          original: 'δουλικώτατον μέν ἐστι τὸ τρυφᾶν, βασιλικώτατον δὲ τὸ πονεῖν.',
          author: 'Plutarco', work: 'Vita di Alessandro 40, 2',
          source: 'https://penelope.uchicago.edu/Thayer/E/Roman/Texts/Plutarch/Lives/Alexander*/5.html' },
        { it: 'Se bevo da solo, questi uomini si perderanno d\'animo.',
          original: 'ἂν γὰρ αὐτός, ἔφη, πίω μόνος, ἀθυμήσουσιν οὗτοι.',
          author: 'Plutarco', work: 'Vita di Alessandro 42 (l\'elmo pieno d\'acqua restituito, nell\'inseguimento di Dario)',
          source: 'https://penelope.uchicago.edu/Thayer/E/Roman/Texts/Plutarch/Lives/Alexander*/5.html' },
        { it: 'Non rubo la vittoria.',
          original: 'οὐ κλέπτω τὴν νίκην.',
          author: 'Plutarco', work: 'Vita di Alessandro 31, 7 (vigilia di Gaugamela)',
          source: 'https://penelope.uchicago.edu/Thayer/E/Roman/Texts/Plutarch/Lives/Alexander*/4.html' },
        { it: 'Sul davanti del mio corpo non è rimasta una sola parte senza ferite.',
          original: 'ὡς ἔμοιγε οὐκ ἔστιν ὅ τι τοῦ σώματος τῶν γε δὴ ἔμπροσθεν μερῶν ἄτρωτον ὑπολέλειπται',
          author: 'Arriano', work: 'Anabasi VII 10, 2 (discorso di Opi, 324 a.C.)',
          source: 'https://en.wikisource.org/wiki/The_Anabasis_of_Alexander/Book_VII/Chapter_X' },
        { it: 'Ragazzi, mio padre arriverà prima di noi su tutto: a me non lascerà nessuna impresa grande e splendida da compiere con voi.',
          original: 'ὦ παῖδες, πάντα προλήψεται ὁ πατήρ· ἐμοὶ δὲ οὐδὲν ἀπολείψει μεθʼ ὑμῶν ἔργον ἀποδείξασθαι μέγα καὶ λαμπρόν.',
          author: 'Plutarco', work: 'Vita di Alessandro 5',
          source: 'https://penelope.uchicago.edu/Thayer/E/Roman/Texts/Plutarch/Lives/Alexander*/3.html' }
      ]
    },
    {
      n: 5, id: 'napoleone', name: 'Napoleone', full: 'Napoleone',
      art: 'art/napoleone.jpg', pos: '50% 40%', icon: 'cap-napoleone',
      episode: {
        text: 'Aprile 1814. A Fontainebleau Napoleone abdica; il 20 aprile saluta la Vecchia Guardia. Lo aspetta l\'esilio sull\'isola d\'Elba. Impero, esercito, corona: tutto perso. Meno di un anno dopo, il 1° marzo 1815, sbarca a Golfe-Juan con poco più di mille uomini e punta su Parigi attraverso le montagne. Il 7 marzo, vicino a Laffrey, la strada è sbarrata da un battaglione del 5° di linea, mandato ad arrestarlo. Lui ordina ai suoi di non sparare. Avanza da solo verso i soldati che hanno l\'ordine di fermarlo: «Se c\'è tra voi un soldato che vuole uccidere il suo imperatore, eccomi». Nessuno spara. Il battaglione passa dalla sua parte. La sera entra a Grenoble. Il 20 marzo è alle Tuileries, che Luigi XVIII ha abbandonato in fretta nella notte. Diciannove giorni per passare da esiliato a padrone di Parigi. Quando sei finito non lo decidono gli altri.',
        sources: []
      },
      stories: [
        { text: 'Brienne, 15 maggio 1779. Un bambino corso di nove anni entra alla scuola militare. È più povero dei compagni e mastica appena il francese: lo studia da quattro mesi, al collegio di Autun. Non scappa. Resta a Brienne più di cinque anni, fino all\'esame del 1784 che gli apre la Scuola militare di Parigi. Quel ragazzino diventerà imperatore dei francesi.',
          source: 'https://www.napoleon.org/histoire-des-2-empires/chronologies/1769-1793-la-jeunesse-dun-futur-empereur/ ; https://www.napoleon.org/histoire-des-2-empires/articles/les-compagnons-de-napoleon-a-brienne' },
        { text: 'Tolone, notte tra il 16 e il 17 dicembre 1793. Bonaparte, 24 anni, è nell\'assalto al forte detto Piccolo Gibilterra. Si combatte corpo a corpo tutta la notte. Un sergente britannico lo ferisce a una coscia. Al mattino il forte è preso. Il 18 la flotta anglo-spagnola lascia Tolone. Il 22 dicembre Bonaparte è generale di brigata.',
          source: 'https://www.herodote.net/18_decembre_1793-evenement-17931218.php ; https://fr.wikipedia.org/wiki/Siège_de_Toulon_(1793) ; https://en.wikipedia.org/wiki/Siege_of_Toulon_(1793)' },
        { text: '16-20 maggio 1800, Gran San Bernardo. L\'Armata di riserva, circa 40.000 uomini, attraversa le Alpi nella neve e nel freddo. I cannoni viaggiano dentro tronchi d\'albero scavati, trascinati come slitte. Bonaparte sale a dorso di mulo. Secondo la tradizione, sul ghiaccio il mulo scivola verso il precipizio e la guida Pierre-Nicolas Dorsaz lo trattiene. Si riparte.',
          source: 'https://www.napoleon.org/magazine/lieux/col-du-grand-saint-bernard/ ; https://www.napoleon.org/histoire-des-2-empires/iconographie/affut-traineau-ayant-servi-a-lartillerie-du-grand-saint-bernard/ ; https://en.wikipedia.org/wiki/Pierre_Nicholas_Dorsaz' },
        { text: 'Marengo, 14 giugno 1800. Dalla mattina gli austriaci attaccano e i francesi arretrano; a Marengo i soldati di Victor restano a corto di munizioni. Bonaparte richiama Desaix, che arriva verso le 17 con la divisione Boudet. Poi artiglieria, la carica della cavalleria di Kellermann, il contrattacco. Desaix cade. A sera il campo di battaglia è francese: una giornata persa, ribaltata.',
          source: 'https://en.wikipedia.org/wiki/Battle_of_Marengo ; https://fr.wikipedia.org/wiki/Bataille_de_Marengo ; https://www.britannica.com/event/Battle-of-Marengo' },
        { text: 'Beresina, 26-29 novembre 1812, ritirata di Russia. I 400 pontieri del generale Éblé lavorano immersi nell\'acqua gelata e montano due ponti per l\'esercito in fuga. Uno cede il 27 e lo riparano in serata. Gran parte di loro muore di freddo. Éblé muore di sfinimento a Königsberg, a fine dicembre.',
          source: 'https://www.cheminsdememoire.gouv.fr/sites/default/files/2022-08/Berezina.pdf ; https://www.herodote.net/26_novembre_1812-evenement-18121126.php' }
      ],
      quotes: [
        { it: 'La sola differenza tra me e gli altri sovrani è che le difficoltà li fermano, e io amo superarle, quando mi è dimostrato che lo scopo è grande, nobile, degno di me e della nazione che governo.',
          original: 'La seule différence entre moi et les autres souverains, c\'est que les difficultés les arrêtent et que j\'aime à les surmonter, quand il m\'est démontré que le but est grand, noble, digne de moi et de la nation que je gouverne.',
          author: 'Napoleone Bonaparte', work: 'Parole riferite da Caulaincourt, Mémoires du général de Caulaincourt, t. 2, éd. des Équateurs, 2012, p. 217 (1a ed. 1933)',
          source: 'https://fr.wikiquote.org/wiki/Napoléon_Ier' },
        { it: 'Non compiangete la mia sorte; se ho accettato di sopravvivermi, è per servire ancora la nostra gloria; voglio scrivere le grandi cose che abbiamo fatto insieme!',
          original: 'Ne plaignez pas mon sort ; si j\'ai consenti à me survivre, c\'est pour servir encore à notre gloire ; je veux écrire les grandes choses que nous avons faites ensemble !',
          author: 'Napoleone Bonaparte', work: 'Addii di Fontainebleau, 20 aprile 1814 (Fain, Manuscrit de 1814, 1830, pp. 251-252)',
          source: 'https://www.napoleon.org/histoire-des-2-empires/articles/les-adieux-de-fontainebleau-a-la-vieille-garde-20-avril-1814' },
        { it: 'Soldati della mia Vecchia Guardia, vi do il mio addio. Da vent\'anni vi ho trovati costantemente sulla via dell\'onore e della gloria.',
          original: 'Soldats de ma vieille Garde, je vous fais mes adieux. Depuis vingt ans, je vous ai trouvés constamment sur le chemin de l\'honneur et de la gloire.',
          author: 'Napoleone Bonaparte', work: 'Addii di Fontainebleau, 20 aprile 1814 (Fain, Manuscrit de 1814, 1830, pp. 251-252)',
          source: 'https://www.napoleon.org/histoire-des-2-empires/articles/les-adieux-de-fontainebleau-a-la-vieille-garde-20-avril-1814' },
        { it: 'Il mio popolo vi rivedrà con gioia, e vi basterà dire «Ero alla battaglia di Austerlitz» perché vi si risponda: «Ecco un valoroso».',
          original: 'Mon peuple vous reverra avec joie, et il vous suffira de dire « J\'étais à la bataille d\'Austerlitz », pour que l\'on réponde, « Voilà un brave ».',
          author: 'Napoleone Bonaparte', work: 'Proclamazione dopo Austerlitz, 3 dicembre 1805 (Pascal, Les bulletins de la Grande Armée, 1844, vol. III, pp. 169-187)',
          source: 'https://www.napoleon.org/histoire-des-2-empires/articles/proclamation-apres-austerlitz-12-frimaire-an-xiv-3-decembre-1805/' },
        { it: 'Mi chiamino come vogliono: non mi impediranno di essere me stesso!',
          original: 'Qu\'ils m\'appellent comme ils voudront, ils ne m\'empêcheront pas d\'être moi !',
          author: 'Napoleone Bonaparte', work: 'Riferite da Las Cases, Mémorial de Sainte-Hélène, 1842, t. I, cap. 1, p. 45 (agosto 1815, a bordo del Northumberland)',
          source: 'https://fr.wikisource.org/wiki/Mémorial_de_Sainte-Hélène_(1842)/Tome_1/Chapitre_01' }
      ]
    },
    {
      n: 6, id: 'nietzsche', name: 'Nietzsche', full: 'Nietzsche',
      art: 'art/nietzsche.jpg', pos: '70% 30%', icon: 'cap-nietzsche',
      episode: {
        text: 'Inverno 1882-83, Rapallo. Nietzsche ha 38 anni ed è senza cattedra da più di tre: nel 1879 la malattia lo ha costretto a lasciare Basilea. Emicranie, occhi che cedono. Vive in un piccolo albergo proprio sul mare. L\'inverno è freddo e piovosissimo, e di notte il mare grosso non lo lascia dormire. Ogni mattina sale tra i pini lungo la strada per Zoagli. Ogni pomeriggio, quando il corpo glielo concede, fa il giro della baia di Santa Margherita fino a Portofino. Su quei due sentieri gli arriva il primo Zarathustra, il libro dell\'Übermensch. Lo scrive in circa dieci giorni. Anni dopo, in Ecce Homo, lo spiega così: tutto ciò che è decisivo nasce «nonostante». Le condizioni giuste non arrivano mai. Esci e cammina lo stesso.',
        sources: [
          'Ecce Homo, «Così parlò Zarathustra» §1 e §4'
        ]
      },
      stories: [
        { text: 'Luglio 1870, scoppia la guerra franco-prussiana. Ad agosto il giovane professore di Basilea parte come infermiere volontario con le truppe prussiane. Tra i feriti si ammala di difterite e dissenteria e ne esce distrutto. Nessuno lo obbligava: il fronte l\'ha scelto lui. Chi sceglie la strada dura paga per primo, e impara per primo.',
          source: 'https://en.wikipedia.org/wiki/Friedrich_Nietzsche' },
        { text: '1879. A 34 anni Nietzsche lascia la cattedra di Basilea perché la salute è crollata. Scrive che allora era vivo, ma «senza vedere tre passi davanti a sé». Passa l\'estate a St. Moritz «come un\'ombra», l\'inverno a Naumburg, il più povero di sole della sua vita. Proprio in quei mesi nasce Il viandante e la sua ombra. Il punto più basso non ha fermato la penna.',
          source: 'Ecce Homo, «Perché sono così saggio» §1, https://www.gutenberg.org/ebooks/7202' },
        { text: 'In Ecce Homo Nietzsche racconta le emicranie che duravano tre giorni senza sosta, con vomito. Proprio in mezzo a quel martirio, dice, pensava con una lucidità da dialettico. Dal suo primo inverno a Genova, 1880-81, esce Aurora. Il dolore non decide quanto vali. Decide solo quanto ti costa.',
          source: 'Ecce Homo, «Perché sono così saggio» §1, https://www.gutenberg.org/ebooks/7202' },
        { text: 'Agosto 1881, Alta Engadina. Nietzsche cammina nei boschi lungo il lago di Silvaplana e si ferma vicino a un enorme masso a piramide, non lontano da Surlej. Lì gli arriva l\'idea dell\'eterno ritorno. La annota su un foglio: «6000 piedi al di là dell\'uomo e del tempo». Le idee grandi arrivano a chi si muove.',
          source: 'Ecce Homo, «Così parlò Zarathustra» §1, https://www.gutenberg.org/ebooks/7202' },
        { text: '1882. Gli occhi di Nietzsche cedono e scrivere a mano diventa un tormento. Si fa spedire da Copenaghen una «sfera da scrivere» Malling-Hansen, una delle prime macchine da scrivere. Arriva danneggiata dal viaggio e non riuscirà mai a padroneggiarla, ma ci batte una sessantina di testi. Non aspettare lo strumento perfetto: usa quello che hai.',
          source: 'https://en.wikipedia.org/wiki/Hansen_Writing_Ball' },
        { text: '1885. Nietzsche finisce la quarta parte di Così parlò Zarathustra. I suoi libri quasi non si vendono. Ne fa stampare appena 40 copie e ne distribuisce solo una parte agli amici più stretti. Oggi quel libro si legge in tutto il mondo. Fai il lavoro anche quando nessuno guarda.',
          source: 'https://en.wikipedia.org/wiki/Friedrich_Nietzsche' }
      ],
      quotes: [
        { it: 'Dalla scuola di guerra della vita. Ciò che non mi uccide mi rende più forte.',
          original: 'Aus der Kriegsschule des Lebens. - Was mich nicht umbringt, macht mich stärker.',
          author: 'Friedrich Nietzsche', work: 'Götzen-Dämmerung (1889), «Sprüche und Pfeile» §8',
          source: 'https://www.gutenberg.org/ebooks/7203' },
        { it: 'Se si ha il proprio perché della vita, si sopporta quasi ogni come.',
          original: 'Hat man sein warum? des Lebens, so verträgt man sich fast mit jedem wie?',
          author: 'Friedrich Nietzsche', work: 'Götzen-Dämmerung, «Sprüche und Pfeile» §12',
          source: 'https://www.gutenberg.org/ebooks/7203' },
        { it: 'Io vi insegno il superuomo. L\'uomo è qualcosa che deve essere superato. Che cosa avete fatto per superarlo?',
          original: 'Ich lehre euch den Übermenschen. Der Mensch ist Etwas, das überwunden werden soll. Was habt ihr gethan, ihn zu überwinden?',
          author: 'Friedrich Nietzsche', work: 'Also sprach Zarathustra, I, «Zarathustra\'s Vorrede» §3 (1883)',
          source: 'https://www.gutenberg.org/ebooks/7205' },
        { it: 'L\'uomo è una corda tesa tra l\'animale e il superuomo: una corda sopra un abisso.',
          original: 'Der Mensch ist ein Seil, geknüpft zwischen Thier und Übermensch, - ein Seil über einem Abgrunde.',
          author: 'Friedrich Nietzsche', work: 'Zarathustra, Vorrede §4',
          source: 'https://www.gutenberg.org/ebooks/7205' },
        { it: 'Io vi dico: bisogna avere ancora del caos dentro di sé per poter partorire una stella danzante.',
          original: 'Ich sage euch: man muss noch Chaos in sich haben, um einen tanzenden Stern gebären zu können.',
          author: 'Friedrich Nietzsche', work: 'Zarathustra, Vorrede §5',
          source: 'https://www.gutenberg.org/ebooks/7205' },
        { it: 'Eppure, e quasi a prova della mia tesi che tutto ciò che è decisivo nasce «nonostante», fu in questo inverno e in queste condizioni avverse che nacque il mio Zarathustra.',
          original: 'Trotzdem und beinahe zum Beweis meines Satzes, dass alles Entscheidende "trotzdem", entsteht, war es dieser Winter und diese Ungunst der Verhältnisse, unter denen mein Zarathustra entstand.',
          author: 'Friedrich Nietzsche', work: 'Ecce Homo, «Warum ich so gute Bücher schreibe», «Also sprach Zarathustra» §1',
          source: 'https://www.gutenberg.org/ebooks/7202' },
        { it: 'La mia formula per la grandezza nell\'uomo è amor fati: non volere nulla di diverso, né in avanti, né indietro, né per tutta l\'eternità. Non solo sopportare il necessario, e ancor meno nasconderlo (ogni idealismo è menzogna di fronte al necessario), ma amarlo...',
          original: 'Meine Formel für die Grösse am Menschen ist amor fati: dass man Nichts anders haben will, vorwärts nicht, rückwärts nicht, in alle Ewigkeit nicht. Das Nothwendige nicht bloss ertragen, noch weniger verhehlen - aller Idealismus ist Verlogenheit vor dem Nothwendigen -, sondern es lieben...',
          author: 'Friedrich Nietzsche', work: 'Ecce Homo, «Warum ich so klug bin» §10',
          source: 'https://www.gutenberg.org/ebooks/7202' },
        { it: 'Solo i pensieri nati camminando hanno valore.',
          original: 'Nur die ergangenen Gedanken haben Werth.',
          author: 'Friedrich Nietzsche', work: 'Götzen-Dämmerung, «Sprüche und Pfeile» §34',
          source: 'https://www.gutenberg.org/ebooks/7203' }
      ]
    },
    {
      n: 7, id: 'tu', name: 'Tu', full: 'Tu',
      art: 'art/tu.jpg', pos: '50% 40%', icon: 'cap-tu',
      episode: {
        text: '',
        sources: []
      },
      stories: [],
      quotes: []
    }
  ],

  patrons: { forza: 'ercole', mente: 'nietzsche', disciplina: 'alessandro', corpo: 'achille' },
  lines: {
    focus: [
      { when: 'idle', strike: 'Comincio domani.', line: 'Comincio adesso.' },
      { when: 'idle', strike: 'Prima sistemo la scrivania.', line: 'La scrivania va bene così. Si parte.' },
      { when: 'idle', strike: 'Oggi non è giornata.', line: 'Nessuna lo è. Parto lo stesso.' },
      { when: 'idle', strike: 'Aspetto di averne voglia.', line: 'La voglia non arriva. Arrivo io.' },
      { when: 'idle', strike: 'Il masso può aspettare.', line: 'Il masso è lì. Torno sotto.' },
      { when: 'idle', strike: 'Ancora cinque minuti.', line: 'Cinque minuti diventano un\'ora. Avvio.' },
      { when: 'idle', strike: 'Quando sarò pronto.', line: 'Pronto non lo sarò mai. Vado.' },
      { when: 'idle', strike: 'Tanto non cambia niente.', line: 'Cambia se lo comincio.' },
      { when: 'run', strike: 'Ne ho abbastanza.', line: 'Ne ho ancora.' },
      { when: 'run', strike: 'Guardo un attimo il telefono.', line: 'Il telefono aspetta. Il masso no.' },
      { when: 'run', strike: 'Il masso pesa troppo.', line: 'Pesa uguale. Spingo uguale.' },
      { when: 'run', strike: 'Non sto capendo niente.', line: 'Rileggo. Finché entra.' },
      { when: 'run', strike: 'Mi alzo un attimo.', line: 'Resto seduto. Il round non è finito.' },
      { when: 'run', strike: 'A che serve tutto questo?', line: 'Le domande dopo. Adesso la pagina.' },
      { when: 'run', strike: 'A metà può bastare.', line: 'A metà il masso torna giù.' },
      { when: 'run', strike: 'La testa è altrove.', line: 'La riporto qui. Riga dopo riga.' },
      { when: 'pause', strike: 'Già che ci sono, chiudo.', line: 'Pausa vuol dire che torno.' },
      { when: 'pause', strike: 'Ormai ho staccato.', line: 'Ho staccato le mani, non la testa.' },
      { when: 'pause', strike: 'Il masso è rotolato giù.', line: 'Scendo a riprenderlo. Come sempre.' },
      { when: 'pause', strike: 'Mi merito di smettere.', line: 'Mi merito di finire.' },
      { when: 'pause', strike: 'Riprendo più tardi.', line: 'Più tardi non esiste. Tra poco sì.' },
      { when: 'pause', strike: 'Il timer può restare fermo.', line: 'Fermo il timer, non io.' },
      { when: 'pause', strike: 'Per oggi chiudo così.', line: 'Respiro. Poi torno sotto il masso.' },
      { when: 'pause', strike: 'Solo un episodio.', line: 'Un bicchiere d\'acqua. Niente schermi.' },
      { when: 'resume', strike: 'Ho perso il filo.', line: 'Lo riprendo dall\'ultima riga.' },
      { when: 'resume', strike: 'Non è più la stessa cosa.', line: 'Non serve che lo sia. Serve finirla.' },
      { when: 'resume', strike: 'Ripartire costa troppo.', line: 'Costa. Pago e riparto.' },
      { when: 'resume', strike: 'Il masso è di nuovo in fondo.', line: 'Di nuovo sotto. Di nuovo su.' },
      { when: 'resume', strike: 'Ho mollato di nuovo.', line: 'Ci riprovo.' },
      { when: 'resume', strike: 'Ho già sprecato troppo tempo.', line: 'Quello è andato. Questo no.' },
      { when: 'resume', strike: 'Mi sono raffreddato.', line: 'Mi scaldo spingendo.' },
      { when: 'resume', strike: 'Non ricordo dov\'ero.', line: 'Ero qui. Sono ancora qui.' },
      { when: 'goal', strike: 'Non ci arrivo mai.', line: 'Fatto. Il masso è in cima.' },
      { when: 'goal', strike: 'Era troppo per me.', line: 'Era tanto. L\'ho fatto.' },
      { when: 'goal', strike: 'Tanto domani si ricomincia.', line: 'Domani si ricomincia. Oggi è fatto.' },
      { when: 'goal', strike: 'Non sono uno che finisce.', line: 'Oggi sono uno che finisce.' },
      { when: 'goal', strike: 'Mi sarei fermato prima.', line: 'Non mi sono fermato. Obiettivo preso.' },
      { when: 'goal', strike: 'Volevo saltare oggi.', line: 'Non ho saltato. Segno e respiro.' },
      { when: 'goal', strike: 'Era solo un giorno.', line: 'Un giorno fatto. Uno in più nella fila.' },
      { when: 'goal', strike: 'Il masso vince sempre.', line: 'Oggi il masso l\'ho portato su.' },
      { when: 'over', strike: 'Ho fatto il mio, basta così.', line: 'Il mio l\'ho fatto. Questo è in più.' },
      { when: 'over', strike: 'Oltre non serve.', line: 'Il masso non sa che ho finito.' },
      { when: 'over', strike: 'Mi fermo finché sono avanti.', line: 'Avanti si resta spingendo.' },
      { when: 'over', strike: 'Adesso esagero.', line: 'Esagero oggi. Domani pesa meno.' },
      { when: 'over', strike: 'La cima l\'ho già vista.', line: 'Dalla cima si vede un\'altra salita.' },
      { when: 'over', strike: 'Me lo sono guadagnato, stop.', line: 'Guadagnato. Ne aggiungo un altro.' },
      { when: 'over', strike: 'Nessuno mi chiede di più.', line: 'Lo chiedo io.' },
      { when: 'over', strike: 'Un round in più non cambia niente.', line: 'Cambia chi lo fa.' }
    ],
    levelup: [
      { line: 'Un gradino in più. Il masso è ancora lì.' },
      { line: 'Livello nuovo. Stesso masso, spalle diverse.' },
      { line: 'Più su di ieri. Meno di domani.' },
      { line: 'Non è salito da solo. L\'hai spinto tu.' },
      { line: 'Nessuno l\'ha visto. È successo lo stesso.' },
      { line: 'Il masso pesa uguale. Tu no.' },
      { line: 'Ogni livello è fatto di giorni brutti finiti.' },
      { line: 'Sali di un livello. Poi torni sotto.' },
      { line: 'Questo numero l\'hai scritto con le ore.' },
      { line: 'Il fiato regge. Ancora un gradino.' }
    ],
    chapterTu: [
      { line: 'Gli eroi erano esempi. Da qui il capitolo lo scrivi tu.' },
      { line: 'Nessuno spinge il tuo masso al posto tuo.' },
      { line: 'Le storie degli altri finiscono qui. La tua no.' },
      { line: 'Il nome in cima a questo capitolo è il tuo.' }
    ]
  }
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = HEROES;
  if (root) root.HEROES = HEROES;
})(typeof window !== 'undefined' ? window : null);
