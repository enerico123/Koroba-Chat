// Nom affiché d'une conversation : le nom du groupe, ou le pseudo de l'autre personne en discussion privée.
export const convTitle = (conv) =>
  conv.is_group ? (conv.name || 'Groupe') : (conv.other_user?.username || 'Discussion')
