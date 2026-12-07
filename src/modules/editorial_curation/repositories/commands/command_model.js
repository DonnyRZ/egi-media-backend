const joi=require('joi');
const id=joi.string().uuid().allow(null);
const groups={
  home:{hero:1,trending:3,featuredVideo:1,videos:6},
  media:{lead:1,supporting:3,viral:3,videos:12},
};
function model(page){
  const slots=Object.fromEntries(Object.entries(groups[page==='home'?'home':'media'])
    .map(([name,max])=>[name,joi.array().items(id).max(max).required()]));
  return joi.object({revision:joi.number().integer().min(0).required(),base_revision:joi.number().integer().min(0),
    media_version:page==='home'?joi.valid(null):joi.number().integer().min(1).required(),
    slots:joi.object(slots).required()});
}
module.exports={model,groups};
