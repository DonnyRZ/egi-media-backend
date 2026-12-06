const {hasPermission}=require('../helpers/utils/cms-permissions');
const {ForbiddenError}=require('../helpers/errors');
const {sendResponse}=require('../helpers/utils/response');
module.exports=permission=>(req,res,next)=>{
 if(!hasPermission(req.userMeta?.role,permission))return sendResponse({err:new ForbiddenError('Anda tidak memiliki akses ke fitur ini. Hubungi Super Admin jika akses diperlukan.')},res);
 next();
};
