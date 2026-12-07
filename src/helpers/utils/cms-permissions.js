const EDITORIAL_ROLES=Object.freeze(['superadmin','editor_in_chief','author']);
const LEAD_ROLES=Object.freeze(['superadmin','editor_in_chief']);
const PERMISSIONS=Object.freeze({
 'articles.write':EDITORIAL_ROLES,'articles.approve':LEAD_ROLES,'videos.write':EDITORIAL_ROLES,'videos.approve':LEAD_ROLES,'submissions.review':LEAD_ROLES,
 'curation.manage':EDITORIAL_ROLES,'ads.manage':LEAD_ROLES,'news.read':EDITORIAL_ROLES,'audience.stats':EDITORIAL_ROLES,
 'catalog.manage':LEAD_ROLES,'columns.manage':LEAD_ROLES,'taxonomy.read':EDITORIAL_ROLES,
 'taxonomy.manage':['superadmin'],'users.manage':['superadmin'],'system.manage':['superadmin'],'audit.all':['superadmin'],
});
const isEditorialLead=role=>LEAD_ROLES.includes(role);
const hasPermission=(role,permission)=>Boolean(PERMISSIONS[permission]?.includes(role));
const permissionsFor=role=>Object.keys(PERMISSIONS).filter(permission=>hasPermission(role,permission));
module.exports={EDITORIAL_ROLES,LEAD_ROLES,PERMISSIONS,isEditorialLead,hasPermission,permissionsFor};
