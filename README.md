# Ligne de front

Jeu de stratégie en temps réel dans le navigateur, dans l'esprit d'Age of Empires et d'Empire Earth, de la Première Guerre mondiale à aujourd'hui. Fonctionne sous Windows et Linux, sans installation, avec un navigateur récent (WebGL 2).

Cette version contient le premier âge, 1914-1918 : une carte générée à partir d'un numéro, la récolte, la construction, six unités, neuf bâtiments, une IA à trois niveaux, et des parties de 2 à 4 camps avec diplomatie.

## Lancer le jeu

Il faut Node.js 22.12 ou plus récent.

```sh
npm install
npm run dev      # version de travail, sur http://localhost:5173
npm run build    # produit dist/index.html, un seul fichier autonome
```

`dist/index.html` peut être ouvert directement ou déposé sur n'importe quel hébergement de pages.

## Jouer

Le but est de détruire le quartier général, les casernes et les arsenaux adverses.

- **Clic gauche** : choisir ; tracer un cadre pour un groupe ; double-clic pour toutes les unités du même type.
- **Clic droit** : aller, attaquer, récolter, aider un chantier, fixer un ralliement. Maj enchaîne les ordres.
- **Clavier** : les 12 boutons en bas à droite suivent la disposition du clavier (AZERTY ou QWERTY).
- **Flèches, bords de l'écran, molette** : bouger et zoomer.
- **Ctrl + 1 à 9** : enregistrer un groupe ; le chiffre seul le rappelle.
- **Tab, G, H, Espace, Échap** : sapeur inactif, armée, quartier général, dernière alerte, menu.
- **N** : diplomatie, à partir de trois camps.

## Plusieurs camps

À trois ou quatre camps, le menu propose trois sortes de relations :

- **Diplomatie** : tous ennemis au départ, tout se négocie en jeu.
- **Équipes** : toi et une IA contre les autres, alliances définitives.
- **Guerre totale** : chacun pour soi, aucun accord.

En diplomatie :

- Une **trêve** dure 5 minutes et peut être prolongée pendant la dernière.
- Une **alliance** partage la vue, les soins, les réparations et la victoire. Il doit toujours rester au moins un adversaire.
- **Rompre** un accord laisse 20 secondes de préavis, et tous les camps s'en souviennent.
- Un **don** d'acier ou de pétrole améliore l'opinion d'une IA. Son caractère (loyal, opportuniste ou belliqueux) est affiché.
- Les **signaux** demandent à un allié de l'aide, de l'acier, ou d'attaquer un point de la carte.

Un joueur éliminé peut observer la suite de la partie.

## Vérifier

```sh
npm test                               # règles et déterminisme
npm run bench -- 1000 60               # 1 000 unités, 60 s simulées
npm run tournoi -- 8 hard normal       # 8 parties IA contre IA
npm run melee -- 4 3 libre             # 4 parties à 3 camps ; ou « equipes », « guerre »
```

## Organisation

| Dossier | Rôle |
| --- | --- |
| `src/sim` | Règles du jeu, sans affichage. Déterministe : mêmes ordres, même partie. |
| `src/ai` | IA adverse. Elle passe par les mêmes ordres que le joueur et ne triche pas. |
| `src/host` | Fait tourner les règles dans un Web Worker, à 20 pas par seconde. |
| `src/render` | Affichage 3D (Three.js), modèles construits par le code. |
| `src/client` | Interface, commandes, mini-carte, sons, menus. |

Le moteur n'utilise ni `Math.random`, ni l'heure, ni les fonctions trigonométriques, dont le résultat peut varier d'un navigateur à l'autre ; un test le vérifie. C'est ce qui permettra le multijoueur en n'échangeant que les ordres. L'équilibrage est regroupé dans `src/sim/data.ts`.

## Limites actuelles

- Pas de sauvegarde de partie.
- Un seul âge.

## Suite prévue

1. Âges suivants, jusqu'à la guerre moderne : drones, brouillage, robots.
2. Multijoueur en ligne.
