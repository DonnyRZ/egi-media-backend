const {BadRequestError}=require('../errors');
/** Validate and lock new assignments before content or relation rows are changed. */
function articleTopicGuards(articleId,categoryId,topicIds){
 const ids=Array.isArray(topicIds)?topicIds.slice(0,1):[];
 if(!ids.length)return [];
 return [{query:`SELECT t.id FROM topics t WHERE t.id=ANY($1::uuid[]) AND t.category_id=$2::uuid
  AND (t.navigation_active OR EXISTS(SELECT 1 FROM article_topics old WHERE old.article_id=$3::uuid AND old.topic_id=t.id))
  ORDER BY t.id FOR SHARE OF t`,values:[ids,categoryId||null,articleId],minRowCount:ids.length,
  rowCountError:new BadRequestError('Pilih topik aktif dari media yang dipilih. Topik nonaktif tidak dapat ditambahkan.')}];
}
module.exports={articleTopicGuards};
