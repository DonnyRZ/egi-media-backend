const {BadRequestError, InternalServerError}=require('../errors');

async function columnMediaError(db, categoryId) {
  if (!categoryId) return new BadRequestError('Choose the originating media for this column');
  const result=await db.executeQuery(
    'SELECT category_id FROM media_publications WHERE category_id=$1', [categoryId],
  );
  if (!result) return new InternalServerError('Could not validate the column media');
  return result.rows.length ? null : new BadRequestError('Choose a valid EGI media');
}

module.exports={columnMediaError};
