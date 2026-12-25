# Ligne de front

Jeu de stratégie en temps réel dans le navigateur, dans l'esprit d'Age of Empires et d'Empire Earth, de la Première Guerre mondiale à aujourd'hui. Fonctionne sous Windows et Linux, sans installation, avec un navigateur récent (WebGL 2).

Cette version contient cinq âges, une carte générée à partir d'un numéro, la récolte, la construction, une IA à trois niveaux, et des parties de 2 à 4 camps avec diplomatie, à sauvegarder et reprendre. Huit améliorations se recherchent en cours de partie, des espions passent les lignes, l'infanterie monte dans les blindés et les hélicoptères, des camions marchands relient les camps en paix, et le dernier âge se joue aussi en orbite et dans les réseaux. Une case du menu ajoute les missiles intercontinentaux. On joue seul contre l'ordinateur, ou [à plusieurs](#jouer-à-plusieurs) en ligne.

| Âge | Unités | Nouveaux bâtiments |
| --- | --- | --- |
| Grande Guerre, 1914-1918 | Sapeur, fusilier, mitrailleuse, cavalier, espion, camion marchand, canon de 75, char d'assaut | Quartier général, dépôt, derrick, caserne, arsenal, marché, hôpital, casemate, tranchée, barbelés |
| Guerre mécanisée, 1936-1945 | Fantassin, mitrailleuse légère, lance-roquettes, automitrailleuse, semi-chenillé, char moyen, char lourd, obusier de 105, canon antiaérien, camion-citerne, camion de pièces, faux char, chasseur, bombardier en piqué | Aérodrome, station radar, batterie antiaérienne, raffinerie, centrale électrique, base avancée |
| Guerre froide, 1947-1989 | Fantassin d'assaut, mitrailleuse polyvalente, tireur antichar, tireur sol-air, blindé léger, char principal, lance-roquettes multiple, antiaérien mobile, hélicoptère armé, hélicoptère de transport, chasseur à réaction, avion d'attaque | Héliport, champ de mines, batterie de missiles, fausse batterie ; en option, silo intercontinental et batterie antimissile |
| Guerre de précision, 1990-2010 | Fantassin équipé, tireur d'élite, équipe antichar, véhicule de combat, char composite, canon automoteur, hélicoptère d'attaque, avion de combat, avion furtif | Station satellite, rampe de missiles de croisière |
| Guerre des drones, aujourd'hui | Fusilier moderne, équipe antidrone, pilote de drones, robot de combat, char de combat, brouilleur mobile, drone armé, drone de reconnaissance, drone longue portée | Base de drones, station de brouillage, datacenter |

Plusieurs de ces unités restent formées aux âges suivants, comme l'espion, le camion marchand, le camion-citerne, le camion de pièces, le faux char, le tireur sol-air, l'antiaérien mobile, les hélicoptères ou l'avion furtif.

## Lancer le jeu

Il faut Node.js 22.12 ou plus récent.

```sh
npm install
npm run dev      # version de travail, sur http://localhost:5173
npm run build    # produit dist/index.html, un seul fichier autonome
```

`dist/index.html` peut être ouvert directement ou déposé sur n'importe quel hébergement de pages.

## Test de connexion

`connexion.html`, mis en ligne à côté du jeu, sert quand deux joueurs n'arrivent pas à se relier. Ils ouvrent la page avec le même code : elle dit si leurs navigateurs peuvent se parler directement, avec quel délai, et si leurs appareils calculent exactement la même partie. La liaison passe par [Trystero](https://github.com/dmotz/trystero) (WebRTC), sans compte ni serveur : des relais publics servent seulement à se trouver. Pour y travailler : `npx vite --config vite.connexion.config.ts`, puis `/connexion.html`.

## Mise en ligne

`.github/workflows/pages.yml` compile le jeu à chaque envoi, sans lancer les tests. Sur la branche `main`, il met ensuite le jeu en ligne sur GitHub Pages. Il faut une fois pour toutes choisir « GitHub Actions » comme source dans Settings, Pages. Tant que le dépôt est privé, cette mise en ligne est sautée.

## Jouer

Le but est de détruire le quartier général, les casernes et les arsenaux adverses.

- **Clic gauche** : choisir ; tracer un cadre pour un groupe ; double-clic pour toutes les unités du même type.
- **Clic droit** : aller, attaquer, récolter, aider un chantier, fixer un ralliement. Maj enchaîne les ordres.
- **Clavier** : les 12 boutons en bas à droite suivent la disposition du clavier (AZERTY ou QWERTY).
- **Flèches, bords de l'écran, molette** : bouger et zoomer.
- **Ctrl + 1 à 9** : enregistrer un groupe ; le chiffre seul le rappelle.
- **Tab, G, H, Espace, Échap** : sapeur inactif, armée, quartier général, dernière alerte, menu.
- **N** : diplomatie, à partir de trois camps.
- **B** : toute l'aviation, drones compris.
- **Suppr** : supprimer les unités choisies ou démolir un bâtiment ; une seconde pression confirme. Un bouton « Supprimer » fait la même chose à côté de la fiche.
- **Ctrl + S** : sauvegarde rapide.
- **Embarquer** : choisir des fantassins, puis clic droit sur un transport. Au doigt : bouton « Embarquer », puis le véhicule.
- **Au doigt** : toucher une unité la choisit, deux touches rapides prennent toutes celles du même modèle, toucher la carte donne l'ordre. « Fermer » vide la sélection.

## Époques

Le menu propose une époque de départ (1914, 1936, 1947, 1990, aujourd'hui) et une dernière époque (1918, 1945, 1989, 2010, aujourd'hui).

Le changement d'âge se lance au quartier général. L'infanterie et les hélicoptères sont alors rééquipés sur place ; les véhicules de l'âge précédent restent en service, mais ne sont plus formés.

| Vers | Il faut | Coût | Durée |
| --- | --- | --- | --- |
| Guerre mécanisée | un arsenal | 450 acier, 100 pétrole | 45 s |
| Guerre froide | un aérodrome | 600 acier, 170 pétrole | 45 s |
| Guerre de précision | un héliport | 750 acier, 210 pétrole | 50 s |
| Guerre des drones | une station satellite | 900 acier, 250 pétrole | 55 s |

## Améliorations

Chacune a trois niveaux : le premier dès 1914, le deuxième à partir de la Guerre mécanisée, le troisième à partir de la Guerre de précision. Elles valent aussitôt pour tout le camp, unités déjà formées comprises.

| Bâtiment | Amélioration | Effet de chaque niveau |
| --- | --- | --- |
| Quartier général | Extraction | 8 % d'acier et de pétrole en plus |
| Quartier général | Optiques | Une case de vue en plus, obus plus groupés, espions ennemis démasqués de plus loin |
| Quartier général | Fortification | Les bâtiments subissent 10 % de dégâts en moins |
| Caserne | Armes légères | Fusils, mitrailleuses et canons automatiques : 10 % de dégâts en plus |
| Caserne | Protection de l'infanterie | Soldats à pied et cavaliers subissent 8 % de dégâts en moins |
| Arsenal | Blindage | Véhicules et canons subissent 8 % de dégâts en moins |
| Arsenal | Munitions lourdes | Obus, roquettes, bombes et missiles : 8 % de dégâts en plus |
| Arsenal | Moteurs | Véhicules 7 % plus rapides, 10 % de carburant en moins |

- Coût : 150 acier, puis 290 acier et 50 pétrole, puis 460 acier et 110 pétrole. Durée : 35, 50 puis 65 secondes.
- Un bâtiment mène **une étude à la fois**, sans cesser de former des unités. Annuler rembourse tout.

## Espions

- Formé à la caserne (130 acier, 2 hommes), **deux au plus** par camp, sans arme.
- **Invisible** pour l'ennemi, sauf de tout près. Les sapeurs le démasquent à 3 cases, le quartier général à 4,5, les autres espions à 5 et les tireurs d'élite à 6. Passer par les côtés de la carte évite les patrouilles.
- **S'infiltrer** : choisir l'espion, puis toucher un bâtiment adverse. Sa fiche montre alors ce qui s'y forme et s'y étudie, et les réserves au quartier général. Une pastille en forme de chapeau marque la cachette ; toucher le bâtiment reprend l'espion.
- Après 6 secondes à l'intérieur, il peut agir, puis reste 10 secondes à découvert :
  - **Saboter** arrête le bâtiment pendant 40 secondes : une centrale coupe le courant, un arsenal ne forme plus rien, une base ne fait plus décoller. Un sapeur le remet en marche trois fois plus vite.
  - **Voler** rapporte un niveau d'amélioration que l'adversaire a de plus dans ce bâtiment. Sinon, 15 % de ses réserves : acier au dépôt, pétrole à la raffinerie ou au derrick, les deux au quartier général.
- Espionner un partenaire est possible en diplomatie, mais agir contre lui **rompt l'accord**.

## Leurres

| Leurre | Âge | Fait par | Coût | L'ennemi voit |
| --- | --- | --- | --- | --- |
| Faux char | dès la Guerre mécanisée | arsenal, six au plus | 35 acier | un char de ton âge |
| Fausse batterie | dès la Guerre froide | sapeurs, trois au plus | 45 acier | une batterie de missiles |

- Tant qu'il n'est pas reconnu, l'ennemi le traite comme un vrai : ses chars, ses pilotes de drones et ses missiles tirent dessus, ses avions évitent la fausse batterie.
- Il se trahit dès qu'une troupe au sol s'approche à quatre cases, six pour un espion, sept pour un tireur d'élite. Reconnu, il l'est pour de bon : un œil clignote au-dessus et plus personne ne gâche de tir dessus.
- Avions, drones et satellites s'y trompent. Seul un **datacenter** distingue la toile de l'acier sur les photographies.
- N'importe quel tir le crève. Il ne prend pas de place dans l'armée et ne la suit pas quand tu la choisis d'un coup.
- L'ordinateur s'y laisse prendre comme un joueur, et pose les siens en normal et en difficile.

## Commerce

Le **marché** (140 acier, après la caserne) sert à deux choses.

**Échanger**, au même cours pour tous les camps :

- vendre ou acheter 50 pétrole, ou engager 5 volontaires contre de l'acier ;
- chaque vente fait baisser le cours du pétrole, chaque achat le fait monter, puis il revient lentement à la normale. Le marché garde 20 % de commission.

**Former des camions marchands** (80 acier, un homme, dix au plus) :

- Un camion part seul charger au marché d'un allié ou d'un camp en trêve, sinon au **poste frontière** le plus proche. Il y en a un par camp, en terrain neutre, au bord de la carte : le commerce marche donc aussi à deux camps.
- Plus la route est longue, plus elle rapporte. Un marché partenaire paie 30 % de plus, et son propriétaire touche 35 % du gain.
- Pour choisir la route : clic droit, ou toucher, sur un marché partenaire ou un poste frontière.
- Celui qui détruit un camion ennemi ramasse 25 acier et la moitié du chargement. En normal et en difficile, l'ordinateur envoie de petits groupes couper les routes.

## Transport de troupes

| Transport | Âge | Formé à | Places |
| --- | --- | --- | --- |
| Semi-chenillé | Guerre mécanisée | arsenal | 6 |
| Blindé léger | Guerre froide | arsenal | 6 |
| Véhicule de combat | dès la Guerre de précision | arsenal | 4 |
| Hélicoptère de transport | dès la Guerre froide | héliport | 8 |

- Montent à bord les **soldats à pied** : fusiliers, mitrailleurs, tireurs antichars, pilotes de drones, sapeurs. Pas les espions, ni les cavaliers, ni les canons.
- **Embarquer** fait venir le véhicule à la rencontre des soldats. Un transport choisi seul appelle ceux qui sont à moins de 9 cases. Un groupe mélangé se répartit tout seul.
- À bord, un soldat ne craint rien, mais ne tire pas et ne voit rien. Des pastilles au-dessus du véhicule comptent les places prises.
- **Déposer plus loin** conduit les soldats à un point de la carte. **Débarquer ici** les fait descendre sur place.
- Pendant une **marche d'attaque**, les soldats descendent d'eux-mêmes au contact et combattent. Un déplacement ordinaire ou « Tenir la position » les garde à l'abri.
- Véhicule détruit : les passagers sautent en perdant la moitié de leur santé. **Hélicoptère abattu : tout le monde est perdu.**
- L'hélicoptère passe par-dessus les forêts et l'eau. Chargé, il attend tes ordres sur place, puis rentre à la base avant de manquer de carburant.
- L'ordinateur fait porter son infanterie par ses blindés et dépose des renforts près de tes bâtiments isolés. Une batterie antiaérienne ou un tireur sol-air y suffit.

## Sauvegardes

- La partie est enregistrée **toute seule** toutes les 90 secondes, quand la page passe en arrière-plan et quand on la quitte. Le menu propose alors « Reprendre ta partie ».
- **Sauvegarder** et **Charger** sont dans le menu de pause ; « Sauvegardes » dans le menu principal.
- Tout reste dans le navigateur. **Exporter** crée un fichier, qu'**Importer un fichier** rouvre sur un autre appareil.
- Une partie à plusieurs se reprend [dans un salon](#jouer-à-plusieurs), avec les mêmes joueurs ou d'autres.
- Une partie rechargée continue exactement comme elle aurait continué : positions, ordres en cours, brouillard, accords et intentions des IA.

## Mode test

Une case du menu rend tout gratuit et immédiat pour le joueur : bâtiments, unités, améliorations, changement d'âge. L'ordinateur, lui, paie et attend comme d'habitude. La limite de population reste en place.

## Véhicules et camions-citernes

Dès la Guerre mécanisée, les véhicules ont un réservoir. Le char de 1914, les canons tractés et les robots n'en ont pas.

- **Barre jaune** : ce qui reste. Une goutte orange signale un véhicule presque à sec. En panne, il se traîne à 30 % de sa vitesse, mais tire encore.
- Le plein se fait tout seul à moins de trois cases d'un **quartier général, dépôt, arsenal ou raffinerie**. Il se paie en pétrole : de 6 (automitrailleuse) à 20 (char lourd) pour un réservoir vide. Le bouton « Aller faire le plein » y conduit la sélection. Une [base avancée](#base-avancée) le fait aussi, sur son propre stock.
- Le **camion-citerne** (arsenal, 60 pétrole à bord) sert jusqu'à trois véhicules à la fois. Sans ordre, il va de lui-même vers ceux qui manquent de carburant, évite ceux qui sont sous le feu, et rentre se remplir. « Rester sur place » l'en empêche.
- Un camion chargé **explose** quand il est détruit, et blesse tout le monde autour, amis compris.

## Base avancée

Un relais à bâtir derrière le front dès la Guerre mécanisée, une fois l'arsenal en place (170 acier, 40 pétrole).

- À moins de cinq cases, elle **fait le plein** des véhicules et **répare** véhicules, canons et robots : quatre à la fois, à l'arrêt et sans tirer. Les soldats, eux, se soignent toujours à l'hôpital. Le bouton « Aller se faire réparer » y conduit les engins abîmés.
- Elle vit sur ses stocks, 100 pétrole et 80 pièces. Livrée à moitié pleine, elle ne sert plus à rien une fois vide : couper sa route la neutralise aussi sûrement qu'un bombardement.
- Le **carburant** vient d'un derrick ou d'une raffinerie à 12 cases au plus, par un tuyau, sinon des camions-citernes.
- Les **pièces** viennent de l'arsenal, une pour 1 acier. Le **camion de pièces**, formé à la base avancée, en porte 40 et fait la navette tout seul.
- Détruite, elle explose d'autant plus fort qu'il lui reste du carburant.

### Ce que font les camions sans ordre

| Où tu postes le camion-citerne | Ce qu'il fait |
| --- | --- |
| À l'arrière, près d'un point de remplissage | Sert les véhicules à court, puis livre les aérodromes, héliports et bases avancées sans derrick |
| Au front | Reste avec les troupes et se remplit à la base avancée |

Pour décider toi-même, choisis des camions puis touche la base (clic droit sur ordinateur) : ils la livrent en navette jusqu'à nouvel ordre. « Prendre à une base » fait l'inverse, pour porter son carburant ailleurs. Aucun camion n'approche d'une base sous le feu.

## Raffinerie et courant

- La **raffinerie** augmente de moitié la production de trois derricks et remplit les camions deux fois plus vite. Elle explose si elle est détruite.
- La **centrale électrique** fournit 10 de courant, le quartier général 4. Radar, batterie de missiles et raffinerie en demandent 2 ; station satellite, rampe de missiles, base de drones et station de brouillage en demandent 3 ; le datacenter en demande 6.
- S'il en manque, les bâtiments les plus récents **s'éteignent** : un radar ne voit plus que ses abords, une batterie ne tire plus, les pouvoirs ne se rechargent plus.
- S'il en reste, chaque arsenal en prend 3 et travaille 25 % plus vite. Frapper la centrale adverse aveugle donc tout son camp.

## Carburant des avions

- Chaque appareil a un réservoir, affiché en jaune. Il rentre seul avant la panne sèche.
- **Le plein se prend dans le réservoir de la base** : 80 pétrole à l'aérodrome, 60 à l'héliport. Il en faut de 8 (chasseur à hélice, drone armé) à 20 (avion furtif) pour un appareil vide.
- Un derrick ou une raffinerie à **12 cases au plus** remplit ce réservoir par un tuyau. Le tracé s'affiche quand tu poses le bâtiment. Plus loin, ce sont les camions-citernes qui livrent.
- Réservoir vide, l'appareil **attend au sol** jusqu'à la prochaine livraison.
- Le drone de reconnaissance change de batterie sans pétrole. Les drones et missiles à aller simple tombent quand leur autonomie est épuisée.

## Aviation

- Un aérodrome abrite **quatre avions**. Ils y reviennent seuls pour se réarmer, faire le plein et être réparés.
- Le **chasseur** intercepte de lui-même les avions ennemis proches de sa base. Le **bombardier** lâche deux bombes, puis rentre.
- Un ordre d'attaque se répète, aller-retour après aller-retour, jusqu'à la destruction de la cible.
- Si l'aérodrome tombe, les avions au sol sont perdus, et ceux en vol cherchent une place ailleurs.
- Contre eux : chasseurs, canons et batteries antiaériens, et dans une moindre mesure les mitrailleuses. Le **radar** voit loin.

## Guerre froide et guerre de précision

- L'**hélicoptère** s'arrête en l'air pour tirer et n'a besoin que d'un héliport (quatre places). Le tireur sol-air, l'antiaérien mobile et la batterie de missiles sont faits pour lui.
- Le **lance-roquettes multiple** noie une zone sous douze roquettes, puis recharge longtemps.
- Les **mines** sont invisibles tant que l'ennemi n'est pas à trois cases. Un sapeur les désamorce en marchant dessus.
- La **rampe de missiles** frappe n'importe quel point déjà exploré. Le missile peut être abattu, et un brouilleur le dévie. Elle tire aussi sur les satellites.
- L'**avion furtif** n'est vu que de tout près, par un radar proche ou par un satellite.

## Missiles intercontinentaux

**En option** : la case du menu est décochée au départ, et elle n'apparaît que si la partie atteint la Guerre froide.

- **Silo** (700 acier, 300 pétrole, 4 de courant) : un seul par camp, avec une centrale. Son chantier, sa place et l'instant où il est armé sont annoncés à tous. Le premier missile est prêt 90 secondes après la fin des travaux, les suivants toutes les 3 minutes. Le tir lui-même est gratuit.
- **Tir** : sur un point déjà exploré, en deux gestes. Le premier montre la zone, ce qu'elle contient et les accords que le tir romprait. Le second, dans la zone, lance le missile.
- **Alerte** : sirène chez tout le monde et compte à rebours de 40 secondes. La zone visée, 9 cases de rayon, est visible de tous. Un bandeau propose d'évacuer les unités menacées. C'est aussi le temps de riposter.
- **Impact** : tout le monde est touché, alliés et tireur compris. Au centre, presque rien ne reste debout ; un quartier général intact survit à un missile, pas à deux. L'infanterie enterrée s'en sort mieux.
- **Retombées** : la zone reste dangereuse une minute, sauf pour les robots et ce qui vole.
- **Batterie antimissile** (260 acier, 90 pétrole, 3 de courant, deux au plus) : arrête un missile qui vise à moins de 13 cases d'elle, puis recharge 2 minutes et demie. Sans courant ou sabotée, elle laisse tout passer. Deux tirs rapprochés la débordent.
- **Diplomatie** : tirer sans avoir été visé rompt tous ses accords, et les IA s'en souviennent. Riposter ne coûte rien.

L'IA évacue, riposte, et n'ouvre le feu que si aucun ennemi ne peut lui répondre, ou si tout est perdu. Au niveau facile, elle ne bâtit pas de silo et ne fuit que les retombées.

## Satellites

Une station satellite (Guerre de précision, 250 acier, 70 pétrole) met **un satellite au choix** en orbite. En changer est gratuit et prend 40 secondes.

| Satellite | Effet |
| --- | --- |
| Observation, au départ | Photographie une bande de 16 cases de large, d'un bord à l'autre de la carte : 15 pétrole, toutes les 70 secondes |
| Navigation | Véhicules 10 % plus rapides ; obus et roquettes tombent 40 % plus groupés et visent là où sera une cible en mouvement ; missiles de croisière et drones longue portée dévient moitié moins sous le brouillage |
| Communications | Unités et bâtiments voient une case plus loin ; les drones tiennent trois fois plus longtemps sous le brouillage |

- Le satellite passe **au-dessus de la station, puis du point choisi**. Sa bande s'affiche avant le tir, sur la carte et la mini-carte.
- Il montre tout ce qu'il survole, avions furtifs et mines compris, sauf les soldats à bord d'un véhicule.
- **Le ciel est public** : tout le monde voit la bande 6 secondes avant le passage. De quoi bouger ses troupes, ou abattre le satellite.
- La **rampe de missiles** abat un satellite ennemi (110 acier, 50 pétrole). Le remplaçant arrive seul après deux minutes. Une station sans courant perd aussi l'usage du sien.

## Guerre des drones

- Un **pilote** (caserne) lance un drone FPV kamikaze toutes les 8 secondes, jusqu'à 15 cases, à condition que quelqu'un voie la cible.
- Le **drone de reconnaissance** (base de drones) sert d'yeux aux pilotes et à l'artillerie. Il revient seul changer de batterie.
- Le **drone longue portée** traverse la carte et s'écrase sur un bâtiment. Le **drone armé** (aérodrome) tire quatre missiles et rentre.
- Le **brouillage** (brouilleur mobile, 9 cases ; station, 12 cases) fait tomber les drones radio ennemis, dévie les drones longue portée et ralentit les robots. Il ne gêne pas son propre camp. Le cercle rouge des brouilleurs ennemis connus s'affiche quand la sélection y est sensible.
- La **fibre optique**, à choisir sur les pilotes, ignore le brouillage, mais ramène la portée à 10 cases. Les missiles, l'artillerie et le drone armé, relié par satellite, l'ignorent aussi.
- Contre les drones : équipe antidrone, véhicule de combat, antiaérien mobile, batterie antiaérienne. La **batterie de missiles** vise surtout les avions.
- Le **char de combat** détruit une roquette ou un missile toutes les 10 secondes, mais pas les drones.
- Les **robots** et les drones ne consomment aucun homme.

## Datacenter et cyberattaque

Le datacenter (guerre des drones) est cher et très gourmand en courant. Tant qu'il en a :

- les **études** et la **base de drones** avancent moitié plus vite ;
- l'acier et le pétrole rentrent **12 % mieux** ;
- un drone FPV **brouillé finit seul sa course**, un peu moins précisément ;
- le satellite d'observation photographie une bande de 24 cases au lieu de 16.

Il lance aussi des **cyberattaques** (60 acier, 30 pétrole, toutes les 80 secondes) sur un point déjà exploré. Dans un rayon de 7 cases, centrales, quartier général et bâtiments électriques ennemis sont coupés pendant 20 secondes : plus de radar, de missiles ni de brouillage. C'est le moment d'attaquer. Un adversaire qui a son propre datacenter s'en remet en 10 secondes.

Un espion entré dans un datacenter peut y voler n'importe quelle amélioration.

## Jouer à plusieurs

De 2 à 4 joueurs, chacun sur son ordinateur ou son téléphone, sans inscription. « Jouer à plusieurs » ouvre un salon : envoie le lien, ou dicte le code de six caractères. Il n'y a pas de liste publique, on n'entre que sur invitation.

- Celui qui ouvre le salon règle la partie : époque, nombre de camps, relations, carte, missiles. Chacun choisit son nom, sa couleur, et son équipe s'il y en a. S'il s'en va, un autre prend la main.
- L'ordinateur tient les camps libres. On peut donc jouer à deux contre lui, l'un contre l'autre, à deux contre deux, ou négocier à trois ou quatre.
- Un ordre part chez tous et s'exécute au même moment partout, 0,2 à 0,6 seconde plus tard selon la liaison.
- Ouvrir le menu n'arrête pas la partie. Le menu propose une **pause pour tous**, que chacun peut lever.
- Si un joueur ne répond plus, la partie l'attend une minute, avec un compte à rebours, et reprend où elle en était s'il revient. Passé ce délai, ou s'il quitte la partie, l'ordinateur prend son camp. Après 10 secondes, les autres peuvent aussi choisir de ne plus attendre.
- **On peut revenir.** Une page rechargée ramène toute seule dans la partie, en quelques secondes. Après un vrai départ, rouvrir le lien suffit : le salon montre la partie en cours et les places que l'ordinateur garde. Un ami peut aussi prendre l'une d'elles.
- Après une longue coupure de réseau, chacun a pu continuer de son côté. Dès que la liaison revient, tout le monde se retrouve dans une seule partie : celle qui réunit le plus de joueurs, sinon la plus avancée.
- Le bouton **Message**, ou la touche Entrée, envoie une phrase toute prête ou quelques mots, à tous ou aux seuls alliés.
- La vitesse reste à ×1.

La partie s'enregistre toutes les 90 secondes chez chaque joueur, et quand l'un d'eux choisit « Sauvegarder pour tous » (ou Ctrl + S). Pour la **reprendre un autre jour**, un seul la charge depuis le menu : un salon s'ouvre, il envoie le lien, et chacun retrouve sa place. L'ordinateur joue pour les absents, qui peuvent arriver en cours de partie.

Il n'y a pas de serveur de jeu. Des relais publics servent à se trouver, puis les navigateurs se parlent directement et échangent donc leurs adresses IP : joue avec des gens que tu connais. Si deux joueurs d'une partie à trois ou quatre n'arrivent pas à se relier, un troisième fait passer leurs messages. Certains réseaux d'entreprise ou d'hôtel refusent toute liaison directe : la [page de test](#test-de-connexion) le dit.

Tous les joueurs doivent avoir la même version du jeu. Le salon la compare, et demande de recharger la page si elle diffère.

## Plusieurs camps

À trois ou quatre camps, le menu propose trois sortes de relations :

- **Diplomatie** : tous ennemis au départ, tout se négocie en jeu.
- **Équipes** : toi et une IA contre les autres, alliances définitives.
- **Guerre totale** : chacun pour soi, aucun accord.

En diplomatie :

- Une **trêve** dure 5 minutes et peut être prolongée pendant la dernière.
- Une **alliance** partage la vue, les soins, les réparations et la victoire. Il doit toujours rester au moins un adversaire.
- **Rompre** un accord laisse 20 secondes de préavis, et tous les camps s'en souviennent.
- **Négocier** ajoute de l'acier ou du pétrole, donné ou demandé, à une trêve ou à une alliance. L'ordinateur dit parfois son prix par une contre-offre, et réclame un tribut quand il est le plus fort.
- Un **échange** troque acier et pétrole avec un partenaire, sans la commission du marché. Il reste possible entre alliés d'une même équipe.
- On peut **demander à un partenaire d'entrer en guerre** contre un autre camp, avec ou sans paiement. Un camp loyal rechigne à trahir sa parole.
- Ce qu'une IA pense de toi et le nombre d'accords rompus par chacun sont **affichés**.
- Un **don** d'acier ou de pétrole améliore l'opinion d'une IA. Son caractère (loyal, opportuniste ou belliqueux) est affiché.
- Les **signaux** demandent à un allié de l'aide, de l'acier, du pétrole, ou d'attaquer un point de la carte.

Un joueur éliminé peut observer la suite de la partie.

## Vérifier

```sh
npm test                               # règles et déterminisme
npm run bench -- 1000 60 5             # 1 000 unités, 60 s simulées, dernier âge
npm run tournoi -- 8 hard normal       # 8 parties IA contre IA
npm run melee -- 4 3 libre             # 4 parties à 3 camps ; ou « equipes », « guerre »
```

Pour les deux dernières commandes, `AGES=1-5` joue de 1914 à aujourd'hui et `AGES=3-4` de 1947 à 2010. Les âges sont numérotés de 1 à 5.

## Organisation

| Dossier | Rôle |
| --- | --- |
| `src/sim` | Règles du jeu, sans affichage. Déterministe : mêmes ordres, même partie. |
| `src/ai` | IA adverse. Elle passe par les mêmes ordres que le joueur et ne triche pas. |
| `src/host` | Fait tourner les règles dans un Web Worker, à 20 pas par seconde. |
| `src/net` | Jeu à plusieurs : liaison directe, relais entre joueurs, tours verrouillés, salon. |
| `src/render` | Affichage 3D (Three.js), modèles construits par le code. |
| `src/client` | Interface, commandes, mini-carte, sons, menus. |

Le moteur n'utilise ni `Math.random`, ni l'heure, ni les fonctions trigonométriques, dont le résultat peut varier d'un navigateur à l'autre ; un test le vérifie. À plusieurs, seuls les ordres circulent, et chaque appareil calcule toute la partie :

- `link.ts` est le seul fichier qui connaît Trystero.
- `mesh.ts` livre chaque message à tous, dans l'ordre, par un tiers s'il le faut, et renvoie ce qui s'est perdu.
- `lockstep.ts` découpe la partie en tours d'un dixième de seconde. Un tour ne se joue qu'une fois reçus les ordres de tous. Quand un joueur part, les autres se mettent d'accord sur son dernier tour, pour que l'IA le remplace au même instant partout. Une empreinte de la partie est comparée toutes les cinq secondes ; celui dont le calcul s'écarte des autres reprend leur partie.
- `match.ts` relie le moteur, les ordres et les autres joueurs. Pour accueillir quelqu'un, tous enregistrent la partie au même tour, le premier joueur lui envoie cet état, et il suit la partie avant de reprendre son camp.
- `salon.ts` tient la liste des joueurs et les réglages, `party.ts` réunit le tout.

Les tests simulent des réseaux lents, coupés, ou des départs au même moment. `LONGUE=15 npx vitest run tests/longue.test.ts` joue des parties de quinze minutes à travers ce réseau. `TEMPETE=200 npx vitest run tests/tempete.test.ts` tire au sort des rechargements, des pages tuées, des téléphones endormis et des coupures, puis vérifie que tout le monde finit dans la même partie.

L'équilibrage est regroupé dans `src/sim/data.ts`.

## Limites actuelles

- À plusieurs, si tous les joueurs ferment la page, la partie s'arrête : on la reprend à la dernière sauvegarde.
- Les sauvegardes ne suivent pas d'un appareil à l'autre sans passer par un fichier.
- Une sauvegarde faite avec une version plus récente du jeu peut être refusée par une plus ancienne.

## Suite prévue

Les idées, classées par priorité, sont dans [IDEES.md](IDEES.md).

## Licence

Copyright © 2026 loorisr. *Ligne de front* est un logiciel libre, sous [licence publique générale GNU Affero, version 3](LICENSE) (`AGPL-3.0-only`) : chacun peut l'utiliser, l'étudier, le modifier et le partager. Qui en propose une version modifiée, même simplement en ligne, doit en donner le code sous la même licence. Il est fourni sans aucune garantie.

Le jeu embarque Three.js, Trystero et noble-secp256k1 (licence MIT), et les polices Barlow, Barlow Condensed et Stardos Stencil (SIL Open Font License 1.1). Leurs textes sont dans le jeu : menu principal, « Crédits et licences ».
