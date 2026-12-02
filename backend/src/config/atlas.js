// Only this deployment profile targets the migrated cluster.
export function isDeploymentAtlas(uri) {
  try {
    const url = new URL(uri);
    const options = { retryWrites: 'true', w: 'majority', authSource: 'admin' };
    return (
      url.protocol === 'mongodb+srv:' &&
      url.host === 'recipe-hub.7anvb69.mongodb.net' &&
      url.username === 'recipehub_backend' &&
      Boolean(url.password) &&
      url.pathname === '/recipe-hub' &&
      !url.hash &&
      url.searchParams.size === 3 &&
      Object.entries(options).every(
        ([key, value]) => url.searchParams.get(key) === value,
      )
    );
  } catch {
    return false;
  }
}

export async function readAtlasIdentity(db) {
  const { authInfo } = await db.command({ connectionStatus: 1 });
  const users = authInfo.authenticatedUsers;
  const roles = authInfo.authenticatedUserRoles;
  return {
    dedicated:
      users.length === 1 &&
      users[0].user === 'recipehub_backend' &&
      users[0].db === 'admin',
    scoped:
      roles.length === 1 &&
      roles[0].role === 'readWrite' &&
      roles[0].db === 'recipe-hub',
  };
}

export async function requireDeploymentIdentity(db) {
  const { dedicated, scoped } = await readAtlasIdentity(db);
  if (!dedicated || !scoped)
    throw new Error('Atlas deployment identity or role invalid');
}
