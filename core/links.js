// Games whose scores come straight from the game's own records, so nobody posts anything.
//  username: the game publishes player profiles, so a username is enough.
//  friend:   the game only shows scores to friends, so each player must be the commissioner's friend there.
export const LINKS = {
  maptap: { how: 'username', auto: true, label: 'MapTap username', find: 'It is at the top of your MapTap profile.', page: 'https://maptap.gg/profile' },
  krillion: { how: 'friend', label: 'Krillion username', find: 'It is on your Krillion Friends page.', page: 'https://krillion.io/friends' },
};
// Linking is on by default only where it takes no setup. Krillion leagues start on paste, and the commissioner can switch.
export const defaultProof = id => LINKS[id]?.auto ? 'linked' : LINKS[id] ? 'strict' : 'open';
export const linkable = id => !!LINKS[id];
