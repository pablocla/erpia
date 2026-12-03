/**
 * Tenant demo bar (cervecería). El alias público `bar-demo` resuelve por CUIT,
 * así el link de la landing (/menu/bar-demo?mesa=4) es el mismo en local y en prod
 * aunque el empresaId autoincremental difiera.
 */
export const BAR_DEMO_CUIT = "DEMO-BAR-0001"
export const BAR_DEMO_ALIAS = "bar-demo"
export const BAR_DEMO_NOMBRE = "Cervecería Lúpulo Norte (DEMO)"
/** Link público usado por la landing /claver/apps/gastronomia. */
export const BAR_DEMO_MENU_PATH = `/menu/${BAR_DEMO_ALIAS}?mesa=4`
