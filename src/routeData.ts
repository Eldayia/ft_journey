import { defineRouteMiddleware } from '@astrojs/starlight/route-data';

// Affiche la barre de navigation sur toutes les pages, y compris celles
// en template « splash » (comme l'accueil) où Starlight la masque par défaut.
export const onRequest = defineRouteMiddleware((context) => {
  context.locals.starlightRoute.hasSidebar = true;
});
