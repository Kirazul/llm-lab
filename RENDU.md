# RENDU — Évaluation LLM Lab

- **Étudiant** : Mohamed Aziz Mansour
- **Dépôt** : https://github.com/Kirazul/llm-lab
- **Compte AWS** : 471112593865 (us-east-1)

## Étape 1 — Repartir de zéro

Sortie des trois commandes de vérification (1.4) :

```
$ aws sts get-caller-identity --query Account --output text
471112593865
$ aws cloudformation describe-stacks --stack-name llm-lab --query "Stacks[0].StackStatus" --output text
aws: [ERROR]: An error occurred (ValidationError) when calling the DescribeStacks operation: Stack with id llm-lab does not exist
$ aws ecr describe-repositories --query "repositories[].repositoryName" --output text

```

![Vérification du compte](rendu/captures/etape-1-verification.jpg)

## Étape 2 — Lab 4 : CloudFormation

### Sortie de `describe-stacks` (tâche 1)

| Sortie | Valeur |
| --- | --- |
| `InstanceId` | `i-0ba763dc622ee0dab` |
| `Url` | `http://ec2-54-145-3-218.compute-1.amazonaws.com` |

![Pile déployée et sorties](rendu/captures/etape-2-describe-stacks.jpg)

### L'interface répond à une question (tâche 2)

Question : « Explique le cloud en une phrase. » Réponse obtenue en 26 secondes avec `llama3.2:3b`.

![Interface en service](rendu/captures/etape-2-interface.jpg)

## Étape 3 — Lab 5 : le pipeline CI/CD

### Historique de l'onglet Actions

L'exécution n° 3 est rouge : la limite portée à 400 000 caractères fait échouer `test_message_trop_long`. Les exécutions n° 1, 2 et 4 sont réussies.

![Historique des exécutions](rendu/captures/etape-3-historique-actions.jpg)

### L'exécution en échec (tâche 4)

`test` échoue et `deploy` est ignoré : la version en service est restée `65ed07f`.

![Test en échec, déploiement ignoré](rendu/captures/etape-3-test-en-echec.jpg)

Les messages de commit ont été réécrits après ces captures, sans changer les fichiers. Les identifiants actuels sont `d30b859` (au lieu de `65ed07f`), `4557403` (au lieu de `913e0cf`) et `89148ac` (au lieu de `cb979ca`).

## Étape 4 — Lab 6 : le modèle affiné

### L'en-tête de l'interface

![En-tête « eps-assistant · modèle prêt »](rendu/captures/etape-4-entete.jpg)

### Les deux rappels (tâche 5)

| Modèle | Rappel moyen sur 5 questions | Réponses à plus de 80 % |
| --- | --- | --- |
| `llama3.2:3b` (modèle de base) | 43,0 % | 0/5 |
| `eps-assistant` (modèle affiné) | 100,0 % | 5/5 |

![Rappels du modèle de base et du modèle affiné](rendu/captures/etape-4-rappels.jpg)

## Étape 5 — Lab 7 : la recherche documentaire (RAG)

### Une réponse avec sa ligne « Sources » (tâche 5)

![Réponse sur les frais, avec le passage 24 en tête des sources](rendu/captures/etape-5-sources.jpg)

### Les quatre rappels (tâche 6)

| Modèle | Sans RAG | Avec RAG |
| --- | --- | --- |
| `llama3.2:3b` (modèle d'origine) | 35,2 % | 71,7 % |
| `eps-assistant` (modèle affiné) | 100,0 % | 100,0 % |

Mesures sur 5 questions. Le rappel compte les mots de la réponse de référence : le modèle affiné les a appris mot pour mot, alors que le modèle d'origine reformule les passages reçus.

![Les quatre mesures](rendu/captures/etape-5-rappels.jpg)

### La session TEF après le commit (tâche 7)

Avant le commit, l'assistant répondait qu'il n'avait pas cette information. Après l'ajout du paragraphe « Événements », il donne la date et cite sa source, sans réentraînement.

![Réponse sur la session TEF](rendu/captures/etape-5-tef.jpg)

## Partie 1 — Le registre de modèles dans S3

![Registre créé, versionnage activé](rendu/captures/partie-1-versionnage.jpg)

## Partie 2 — La version v1 dans le registre

![Sortie de aws s3 ls](rendu/captures/partie-2-registre-v1.jpg)

## Partie 3 — La description du modèle

Fichier [`deploy/modele.env`](deploy/modele.env), créé dans le commit `45b7d39`.

## Partie 4 — Le script de déploiement

**Pourquoi le script ne télécharge-t-il rien quand le modèle est déjà dans Ollama ? Qu'est-ce que cela apporte pour un retour en arrière ?**

Le nom demandé contient la version (`eps-assistant:v1`). S'il figure dans `ollama list`, le fichier a déjà été téléchargé, vérifié et installé : le refaire coûterait 2 Go de transfert pour le même résultat. Lors d'un retour en arrière, l'ancienne version est encore sur le disque de l'instance. Il suffit de changer `MODEL` et `SYSTEM_PROMPT` dans `.env` et de redémarrer l'application, ce qui prend quelques secondes et ne dépend pas de S3.

**Que se passe-t-il si `MODEL_SHA256` ne correspond pas au fichier téléchargé ? Le `.env` est-il modifié ?**

`sha256sum -c` échoue. Le script supprime le fichier, affiche « Empreinte différente » et s'arrête avec `exit 1` : le job `deploy` devient rouge et les étapes suivantes ne s'exécutent pas. Le `.env` n'est pas modifié, car les commandes `sed` viennent après la vérification. L'ancienne version de l'application et l'ancien modèle restent donc en service.

**Pourquoi créer le modèle sous le nom `eps-assistant:v1`, et non `eps-assistant` ?**

Avec l'étiquette de version, v1 et v2 coexistent dans Ollama au lieu de s'écraser : c'est ce qui permet la détection « Déjà présent » et le retour en arrière rapide. L'en-tête de l'interface et `/api/health` indiquent aussi sans ambiguïté quelle version répond, et le pipeline peut le vérifier. Sans étiquette, Ollama utiliserait `latest`, qui ne dit pas de quelle version il s'agit.

## Partie 5 — Le pipeline déploie le modèle

### L'étape « Déployer le modèle » dépliée

Exécution n° 10, commit `8b8c238`. L'empreinte est vérifiée (`: OK`), puis `eps-assistant:v1` est créé.

![Téléchargement, vérification et création](rendu/captures/partie-5-deployer-modele-1.jpg)

![Fin de l'étape : v1 créée et application basculée](rendu/captures/partie-5-deployer-modele-2.jpg)

### L'en-tête de l'interface

![En-tête avec eps-assistant:v1](rendu/captures/partie-5-entete.jpg)

## Partie 6 — La version v2 dans le registre

**Voie choisie : A**, mon propre assistant, `assistant-sousse`, entraîné sur 46 faits et 4 refus sur la ville de Sousse.

L'entraînement a été fait sur **Kaggle** (Tesla T4) au lieu de Google Colab, avec le notebook du cours. Le fichier est passé directement de Kaggle à l'instance, qui a vérifié son empreinte avant de le déposer dans S3.

![Sortie de aws s3 ls : v1 et v2](rendu/captures/partie-6-registre.jpg)

## Partie 7 — Déployer v2, puis revenir en arrière

### Premier déploiement de v2

Exécution n° 15, commit `6106606`. Le pipeline télécharge v2, vérifie son empreinte (`: OK`) et la crée dans Ollama.

![Déploiement de v2 : téléchargement et empreinte OK](rendu/captures/partie-7-deploiement-v2.jpg)

![Fin du déploiement : assistant-sousse:v2 en service](rendu/captures/partie-7-deploiement-v2-fin.jpg)

### Retour à v1 sans téléchargement

Exécution n° 10 relancée : « Déjà présent dans Ollama : rien à télécharger ».

![Retour à v1](rendu/captures/partie-7-retour-v1.jpg)

### L'interface avec v2

Trois questions sur mon sujet, posées à `assistant-sousse:v2`. L'onglet était ouvert depuis la partie 5 : il montre encore l'ancien style de la page.

![Interface avec assistant-sousse:v2](rendu/captures/partie-7-interface-v2.jpg)

## Partie 8 — L'interface personnalisée

### Avant et après

![Interface avant la partie 8](rendu/captures/partie-8-avant.jpg)

![Interface après la partie 8](rendu/captures/partie-8-apres.jpg)

Modifications 8.1 à 8.4 : couleur principale `#0f766e`, bandeau avec sous-titre, bulles, message d'accueil. Modifications personnelles (8.6) : trois exemples de questions cliquables, police, pied de page avec mon nom et celui de mon assistant, mise en page adaptée aux téléphones.

### Version finale de l'interface (8.6)

Commit `0767d93`. J'ai ensuite remplacé la mise en page par une affiche animée de Sousse vue de la mer, sans toucher aux six identifiants ni au contenu des modifications 8.1 à 8.4 : couleur principale, bandeau et sous-titre, bulles, message d'accueil.

- **Le phare montre l'état du modèle** : éteint si le modèle est absent, allumé s'il est prêt, en rotation pendant une réponse. Sa couleur change lors d'une bascule entre v1 et v2, et un message l'annonce dans la discussion.
- **La lumière** suit la hauteur réelle du soleil à Sousse ; un clic sur l'heure montre l'aube, midi, le coucher du soleil ou la nuit.
- **À l'usage** : bouton « Arrêter », « Nouvelle discussion », exemples de questions adaptés au modèle, question conservée en cas d'erreur, sources dépliables.

Le décor est dessiné en code dans `app/static/scene.js` (canevas 2D et WebGL2), sans image ni bibliothèque. Les deux polices, sous licence libre OFL, sont dans `app/static/polices/`. Une ligne de `main.py` sert ces fichiers, et le test `test_fichiers_de_la_page` vérifie qu'ils sont bien livrés.

![Interface finale, de jour](rendu/captures/partie-8-finale-jour.jpg)

![Interface finale, au coucher du soleil](rendu/captures/partie-8-finale-coucher.jpg)

### Le test en échec (8.5)

Commit `b704908` : le nouveau titre ne contient plus « LLM Lab », donc `test_page_accueil` échoue et `deploy` est ignoré. Le commit `2067cdc` met le test à jour et le pipeline repasse au vert.

![Journal du test en échec](rendu/captures/partie-8-test-en-echec.jpg)

## Partie 9 — Questions de synthèse

**1. Pourquoi le fichier du modèle n'est-il pas dans le dépôt Git ? Qu'est-ce qui y est à la place ?**

Il pèse 2 Go. Git garde chaque version de chaque fichier : le dépôt grossirait de 2 Go par version, et GitHub refuse les fichiers de plus de 100 Mo. Le dépôt contient seulement la description du modèle, `deploy/modele.env` : nom, version, emplacement dans S3, empreinte SHA-256 et prompt système. L'historique Git montre ainsi quel modèle a été déployé, quand et par quel commit.

**2. À quoi sert l'empreinte SHA-256 ? Que se passerait-il si quelqu'un remplaçait le fichier dans S3 sans changer `deploy/modele.env` ?**

Elle identifie le contenu exact du fichier : un seul octet modifié change l'empreinte. Elle détecte donc un téléchargement abîmé ou un fichier remplacé. Si quelqu'un remplaçait le fichier dans S3, le prochain téléchargement échouerait à la vérification : « Empreinte différente », pipeline rouge, `.env` inchangé, ancien modèle toujours en service. Une limite : si cette version est déjà installée dans Ollama, le script ne télécharge rien et ne voit pas le remplacement.

**3. Pourquoi générer une URL d'envoi dans CloudShell plutôt que de coller des identifiants AWS dans Colab ?**

Les identifiants AWS donneraient accès à tout ce que permet le rôle du compte, et ils pourraient rester dans le notebook, son historique ou ses sorties, puis être publiés avec lui. L'URL signée n'autorise qu'une action, le dépôt d'un fichier à un emplacement précis, pendant une heure. Si elle fuit, le risque est limité et disparaît tout seul. C'est le principe du moindre privilège.

**4. Le chemin S3 contient déjà la version. À quoi sert alors le versionnage du bucket ?**

Le chemin `NOM/VERSION/` est une convention : rien n'empêche d'envoyer un autre fichier au même endroit ou de le supprimer par erreur. Le versionnage protège contre cela : S3 garde l'ancien contenu, que l'on peut restaurer, avec la date de chaque dépôt. Le chemin distingue les versions voulues ; le versionnage protège des accidents.

**5. Pourquoi le retour à v1 a-t-il été si rapide ? Que faudrait-il prévoir pour 20 versions successives ?**

v1 était encore installée dans Ollama, sur le disque de l'instance : le script n'a rien téléchargé, il a modifié `.env` et redémarré l'application. Avec 20 versions de 2 Go, il faudrait 40 Go, alors que le disque de l'instance en compte 30. Il faudrait donc un nettoyage automatique qui garde, par exemple, la version en service et les deux précédentes (`ollama rm` pour les autres), supprimer aussi les vieilles images Docker, et conserver toutes les versions dans S3, d'où l'on peut les retélécharger. Une règle de cycle de vie S3 pourrait archiver les plus anciennes.

## Partie 10 (bonus A) — Basculer en direct entre v1 et v2

### Deux réponses à la même question

Question : « Qu'est-ce que le ribat de Sousse ? », posée à l'API de l'application depuis l'instance. L'en-tête `X-Modele` signe chaque réponse ; l'interface l'affiche sous la réponse. v1, qui ne connaît que l'école, invente ; v2 répond juste.

![Réponse signée v1, bascule en direct, réponse signée v2](rendu/captures/partie-10-v1-puis-v2.jpg)

**Correction du script.** Lors de la première bascule, v1 a été retéléchargée alors qu'elle était présente. Cause : `grep -q` ferme le tube dès la première ligne trouvée, `docker compose` échoue alors parfois, et `pipefail` fait conclure que le modèle est absent. Sur 30 essais : 15 erreurs avec `grep -q`, aucune avec `grep … > /dev/null`. Après correction (commit `334a100`), la bascule prend 1,4 s.

### Bascule directe ou bascule par commit (10.5)

**Quel modèle était en service après ce dernier commit, et pourquoi ?**

`assistant-sousse:v2`. J'avais basculé l'application sur v1 en direct, puis envoyé le commit `d9c2b0a` sans toucher à `deploy/modele.env`. Le pipeline applique toujours ce fichier, qui décrit v2 : il a donc annulé la bascule directe.

![En-tête après le commit : assistant-sousse:v2](rendu/captures/partie-10-apres-commit.jpg)

**Pourquoi préfère-t-on, en production, la bascule par commit à la bascule directe ?**

- **Traçabilité** : l'historique Git indique qui a changé de modèle, quand et pourquoi. Une commande tapée sur l'instance ne laisse aucune trace dans le dépôt.
- **Contrôle** : les tests passent avant le déploiement, et le pipeline vérifie ensuite la version et le modèle réellement en service.
- **Reproductibilité** : le dépôt décrit l'état réel du serveur. Après une bascule directe, les deux divergent, et le déploiement suivant annule la bascule sans prévenir.
- **Accès** : personne n'a besoin d'un terminal administrateur sur le serveur.

La bascule directe reste utile pour une démonstration ou une urgence, à condition de reporter ensuite le choix dans `deploy/modele.env`.

## Bonus B — Mon fine-tuning

L'entraînement a été fait sur **Kaggle**, et non dans Google Colab, avec le notebook du cours. Notebook exécuté, avec toutes ses sorties : [`rendu/assistant-sousse-kaggle.ipynb`](rendu/assistant-sousse-kaggle.ipynb).

### L'empreinte de ma v2

`MODEL_SHA256=76e37d4183b951bb03097811cef0eaed8c157241a7a66180b27947dc398c5dee`

| Preuve | Valeur |
| --- | --- |
| Perte moyenne à la 6e époque | 0,001 |
| Rappel avant l'entraînement | 33,7 % (0/50) |
| Rappel après l'entraînement | 96,6 % (47/50) |
| Empreinte calculée dans le notebook | 30/12/2026, 10 h 27 UTC |
| Dépôt dans S3 | 30/12/2026, 10 h 30 min 26 s UTC |
| Commit de la partie 7 (`6106606`) | 30/12/2026, 10 h 30 min 53 s UTC |

### La date de dépôt dans S3

![Sortie de list-object-versions](rendu/captures/bonus-b-versions.jpg)

### Le pipeline a vérifié cette empreinte

![Étape « Déployer le modèle » avec la ligne OK](rendu/captures/partie-7-deploiement-v2.jpg)

### L'interface répond sur mon sujet

![Trois réponses de assistant-sousse:v2](rendu/captures/partie-7-interface-v2.jpg)
