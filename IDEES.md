# Idées pour la suite

Ce qui manque à *Ligne de front* par rapport à Age of Empires, à Empire Earth et à la vraie guerre. Rien de ce qui suit n'est encore dans le jeu, sauf mention contraire. Les chiffres sont des points de départ, à régler par des parties entre IA.

## Ordre conseillé

| Étape | Contenu | Travail | Pourquoi à ce moment |
| --- | --- | --- | --- |
| 1 | Regarder une partie d'amis sans jouer | petit | Celui qui revient suit déjà la partie avant de reprendre son camp : il suffit de l'y laisser |
| 2 | Expérience des unités | petit | Donne une raison de replier ses troupes plutôt que de les perdre |
| 3 | Nations | moyen | Change chaque partie, surtout à plusieurs |

Déjà faits : les améliorations à rechercher, l'espion, le transport de troupes, le datacenter, les satellites, les leurres, le commerce, la diplomatie négociée, le missile intercontinental, le jeu en ligne à plusieurs, avec retour en partie, messages et sauvegarde commune, et la base avancée avec ses camions, décrits dans le [README](README.md).

## Les quatre ajouts demandés

### Espion

**Déjà dans le jeu** : il s'infiltre, renseigne, sabote et vole. Ce qui peut s'y ajouter :

- **Déguisement** : l'ennemi le voit, mais comme un de ses propres fantassins. À lui de remarquer le soldat qui n'obéit pas.
- **Retournement** : un espion démasqué par un autre espion peut changer de camp.
- **Fausse information** : montrer à l'ennemi une armée qui n'existe pas.

### Datacenter

**Déjà dans le jeu** : il accélère les études et les drones, guide les FPV brouillés et lance des cyberattaques. Ce qui peut s'y ajouter :

- **Analyse d'images** : ce que voit un drone de reconnaissance reste marqué quelques secondes de plus pour les pilotes et l'artillerie.
- **Essaim** : plusieurs drones se partagent les cibles sans pilote.
- **Pare-feu** : une amélioration à étudier contre les cyberattaques.

### Satellites

**Déjà dans le jeu** : trois satellites au choix, passages visibles par tous, tirs antisatellites. Ce qui peut s'y ajouter :

- **Débris** : trop de satellites abattus rendent l'orbite dangereuse pour tout le monde.
- **Partage** : en diplomatie, vendre ses photographies à un autre camp.

### Missile intercontinental

**Déjà dans le jeu**, en option au menu : silo annoncé à tous, compte à rebours de 40 secondes, riposte, retombées, batterie antimissile, accords rompus par celui qui tire le premier. Ce qui peut s'y ajouter :

- **Traité** : une clause de plus à négocier, chacun renonce à son silo tant que l'accord tient.
- **Sous-marin** : un silo que personne ne voit, le jour où il y aura une marine.
- **Têtes leurres** : un missile plus cher, que la batterie antimissile manque une fois sur deux.

## Par rapport à Age of Empires et à Empire Earth

- **Améliorations** : les huit premières sont faites. À voir ensuite : aviation, drones, et des choix qui s'excluent (vitesse ou blindage).
- **Commerce** : fait, avec le marché, les camions marchands et les postes frontière. À voir ensuite : trains de marchandises, convois maritimes, taxe laissée au camp qui tient un poste frontière.
- **Diplomatie** : faite, avec tributs, échanges et entrées en guerre négociées. À voir ensuite : vendre une étude, droit de passage, partage de la vue sans alliance.
- **Expérience** : une unité qui survit devient plus précise, puis plus résistante.
- **Nations** : un bonus économique, une unité propre et un défaut pour chacune.
- **Marine** : ports, destroyers, sous-marins, porte-avions. Il faut d'abord des cartes avec de l'eau navigable. Travail important.
- **Formations** : ligne, colonne, blindés devant.
- **Objectifs** : tenir des villages ou des gares, pour gagner sans tout raser.
- **Scénarios et campagne** : une bataille marquante par âge, puis un éditeur de cartes.

## Par rapport à la vraie guerre

- **Transport de troupes** : fait, avec les blindés et les hélicoptères. À voir ensuite : évacuer les blessés vers l'hôpital, tirer depuis le véhicule, parachutistes, canon accroché sous l'hélicoptère.
- **Base avancée** : faite, avec ses stocks de carburant et de pièces. À voir ensuite : y poser et y ravitailler des hélicoptères, la démonter pour la déplacer, soigner les fantassins sur place.
- **Munitions d'artillerie** : des obus comptés, livrés par camion comme le carburant.
- **Leurres** : faits, avec le faux char et la fausse batterie. À voir ensuite : faux aérodrome, drones-appâts qui vident les batteries de missiles, fusées éclairantes des hélicoptères contre les missiles.
- **Nuit et météo**, écartées pour l'instant : vue réduite sans vision thermique, avions cloués au sol par l'orage, boue qui ralentit les roues.
- **Génie** : ponts, déminage par véhicule, abris profonds.
- **Drones navals** et **robots de ravitaillement**.
- **Moral** : une unité encerclée ou écrasée d'obus recule ou se rend.
- **Aide étrangère et sanctions** : un camp soutenu reçoit du matériel, un camp isolé paie son pétrole plus cher.
- **Énergie** : lignes électriques à protéger, groupes électrogènes de secours, réparation de nuit.

## Ce qu'il faut garder

- Chaque ajout doit créer un **choix**, pas une corvée. Ce qui se répète s'automatise, comme les tournées des camions.
- Tout doit se jouer **au doigt** sur un téléphone.
- L'**IA** doit savoir s'en servir et s'en défendre avant que l'ajout soit livré.
- Le moteur reste **déterministe**, sans quoi le jeu à plusieurs casse. Les tests de `tests/longue.test.ts` le vérifient à travers un réseau simulé.
