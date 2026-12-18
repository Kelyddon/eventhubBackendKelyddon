1. Récupérer le jeton CSRF
GET http://localhost:8000/auth/csrf

Attendu : 200 OK, avec :

Copie cette valeur dans l’en-tête X-CSRF-Token des requêtes indiquées ci-dessous. Postman doit conserver le cookie csrfNonce.

Après chaque connexion ou déconnexion, refais ce GET et utilise le nouveau jeton.

2. Inscrire un organisateur
POST http://localhost:8000/auth/register
En-tête : X-CSRF-Token

Attendu : 201 Created avec un id.

Erreur: renvoyer le même corps → 409, email déjà utilisé.

3. Connecter l’organisateur
POST http://localhost:8000/auth/login
En-tête : X-CSRF-Token

Attendu : 200 OK, profil public et cookie accessToken. Le JWT n’apparaît pas dans le JSON.

Test d’erreur : mauvais mot de passe → 401, avec Invalid email or password.

Refais GET /auth/csrf une fois connéecter: le jeton précédent n’est plus valable après connexion.

4. Vérifier l’accès sécurisé
GET http://localhost:8000/auth/me

Attendu : 200 OK, avec l’identifiant, le nom, l’email et le rôle de l’utilisateur connecté.

Test d’erreur : sans cookie de session valide → 401 Unauthorized.

Pour montrer un jeton expiré, il faut attendre son expiration ou s’appuyer sur les tests automatisés ; supprimer le cookie montre une session absente, pas expirée.

5. Créer un événement
POST http://localhost:8000/events
En-tête : X-CSRF-Token
Compte connecté : organisateur

Attendu : 201 Created, avec id et event. Copie l’identifiant pour la suite.

Tests d’erreur :

titre vide ou capacité 0 → 400 ;
sans session → 401 ;
sans CSRF ou avec un compte participant → 403.
Pour la pagination, crée un second événement avec la même catégorie et le même jour, mais un titre différent.

6. Lister les événements avec pagination
GET http://localhost:8000/events?page=1&limit=1

Attendu : 200 OK, avec events, page, limit, total et totalPages.

Puis teste :

La deuxième page affiche l’autre événement s’il y en a au moins deux.

Filtre combiné :

Test d’erreur : GET /events?limit=101 → 400.

la date du filtre correspond à une journée UTC.

7. Consulter un événement
GET http://localhost:8000/events/<id>

Remplace <id> par l’identifiant créé.

Attendu : 200 OK avec l’événement. Cette route est publique.

Test d’erreur : GET /events/inconnu → 404.

8. Modifier un événement
PATCH http://localhost:8000/events/<id>
En-tête : X-CSRF-Token
Compte : organisateur propriétaire ou administrateur.

Attendu : 200 OK avec l’événement modifié. Vérifie ensuite avec GET /events/<id>.

Tests d’erreur :

corps vide {} → 400 ;
autre organisateur ou participant → 403 ;
événement ayant déjà commencé → 409.

9. Supprimer un événement
DELETE http://localhost:8000/events/<id>
En-tête : X-CSRF-Token
Compte : organisateur propriétaire ou administrateur.

Attendu : 204 No Content, sans corps.

Vérifie ensuite avec GET /events/<id> → 404.

Limite : les réservations ne sont pas encore implémentées ; le futur blocage de suppression d’un événement réservé n’est donc pas actif.

10. Se déconnecter
POST http://localhost:8000/auth/logout
En-tête : X-CSRF-Token

Attendu : 200 OK :

Puis GET /auth/me → 401.