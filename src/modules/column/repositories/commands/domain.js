const {isEditorialLead}=require('../../../../helpers/utils/cms-permissions');
const { v4: uuidv4 } = require("uuid");
const Command = require("./command");
const Query = require("../queries/query");
const wrapper = require("../../../../helpers/utils/wrapper");
const logger = require("../../../../helpers/utils/logger");
const {
  localesComplete,
  enqueueColumnTranslation,
} = require("../../../../helpers/utils/columnTranslationEnqueue");
const {
  NotFoundError,
  ConflictError,
  BadRequestError,
  ForbiddenError,
} = require("../../../../helpers/errors");
const ctx = "Column-Command-Domain";
const {columnMediaError}=require('../../../../helpers/utils/column-media');

const generateSlug = (title) => {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-");
  return `${base}-${uuidv4().split("-")[0]}`;
};

const TRANSLATION_LOCALES = ["en", "uz"];
const EDITABLE_STATUSES = ["draft", "pending_approval", "rejected"];

class ColumnCommandDomain {
  constructor(db) {
    this.db = db;
    this.command = new Command(db);
    this.query = new Query(db);
  }

  async writeAudit({
    user_id,
    record_id,
    action,
    old_data = null,
    new_data = null,
    ip_address = null,
    user_agent = null,
    article_title = null,
  }) {
    const { insertAuditLog } = require("../../../../helpers/utils/audit_log");
    const result = await insertAuditLog(this.db, {
      user_id,
      table_name: "columns",
      resource_type: "Column",
      record_id,
      action,
      old_data,
      new_data,
      ip_address,
      user_agent,
      article_title,
    });
    if (result.err) {
      logger.error(ctx, "writeAudit", "Audit log write failed", {
        action,
        record_id,
        user_id,
        error: result.err?.message || result.err,
      });
    }
    return result;
  }

  _buildTranslationValues(translations) {
    const translationValues = {};
    for (const loc of TRANSLATION_LOCALES) {
      const entry = translations?.[loc];
      if (!entry) continue;
      translationValues[`title_${loc}`] = entry.title;
      translationValues[`slug_${loc}`] = generateSlug(entry.title);
      translationValues[`summary_${loc}`] = entry.summary ?? null;
      translationValues[`content_${loc}`] = entry.content;
    }
    return translationValues;
  }

  async _applyPublishedTranslation({ id, actor_id, source, skipIfInFlight = false }) {
    if (localesComplete(source)) {
      const readyResult = await this.command.setTranslationStatus(id, "ready");
      if (readyResult.err) {
        logger.error(ctx, "_applyPublishedTranslation", "Failed to mark ready", readyResult.err);
      }
      return { translation_status: "ready", queued: false };
    }

    if (
      skipIfInFlight &&
      ["pending", "processing"].includes(source.translation_status)
    ) {
      return { translation_status: source.translation_status, queued: false };
    }

    const enqueueResult = await enqueueColumnTranslation({
      db: this.db,
      columnId: id,
      requestedBy: actor_id,
      targetStatus: "published",
    });
    if (enqueueResult.error) {
      logger.error(ctx, "_applyPublishedTranslation", "Enqueue failed", enqueueResult.error);
    }
    return {
      translation_status: enqueueResult.queued ? "pending" : "failed",
      queued: enqueueResult.queued,
    };
  }

  async createColumn(payload) {
    const mediaError=await columnMediaError(this.db,payload.category_id);
    if(mediaError)return wrapper.error(mediaError);
    const {
      author_id, title, summary, content, featured_image, translations, status,
    } = payload;

    const id = uuidv4();
    const slug = generateSlug(title);
    const translationValues = this._buildTranslationValues(translations);

    const result = await this.command.insertColumn({
      imageMetadata: payload,
      category_id: payload.category_id,
      id,
      author_id,
      title,
      slug,
      summary,
      content,
      featured_image,
      status,
      translationValues,
    });

    if (result.err) {
      logger.error(ctx, "createColumn", "Failed to insert column", result.err);
      return wrapper.error(result.err);
    }

    logger.info(ctx, "createColumn", "Column created successfully", { id, status });
    return wrapper.data(result.data);
  }

  async updateColumn(payload) {
    const {
      id, actor_id, actor_role,
      title, summary, content, featured_image, translations,
    } = payload;

    const columnExists = await this.query.findColumnExistsById(id);
    if (columnExists.err) {
      return wrapper.error(new NotFoundError("Column not found"));
    }

    const column = columnExists.data;

    if (!isEditorialLead(actor_role) && column.author_id !== actor_id) {
      return wrapper.error(new ForbiddenError("You are not allowed to update this column"));
    }

    if (!isEditorialLead(actor_role) && !EDITABLE_STATUSES.includes(column.status)) {
      return wrapper.error(
        new BadRequestError(`Cannot edit column with status '${column.status}'`)
      );
    }

    const updatedFields = [];
    if(payload.category_id!==undefined){
      const mediaError=await columnMediaError(this.db,payload.category_id);
      if(mediaError)return wrapper.error(mediaError);
    }
    if(payload.category_id !== undefined) updatedFields.push("category_id");
    for (const key of ["featured_image_alt", "featured_image_caption", "featured_image_credit"]) { if(payload[key] !== undefined) updatedFields.push(key); }
    if (title !== undefined) { updatedFields.push("title"); if(title !== column.title) updatedFields.push("slug"); }
    if (summary !== undefined) updatedFields.push("summary");
    if (content !== undefined) updatedFields.push("content");
    if (featured_image !== undefined) updatedFields.push("featured_image");

    const translationValues = {};
    for (const loc of TRANSLATION_LOCALES) {
      const entry = translations?.[loc];
      if (!entry) continue;
      if (entry.title !== undefined) {
        updatedFields.push(`title_${loc}`);
        if(entry.title !== column[`title_${loc}`]) updatedFields.push(`slug_${loc}`);
        translationValues[`title_${loc}`] = entry.title;
        translationValues[`slug_${loc}`] = generateSlug(entry.title);
      }
      if (entry.summary !== undefined) {
        updatedFields.push(`summary_${loc}`);
        translationValues[`summary_${loc}`] = entry.summary ?? null;
      }
      if (entry.content !== undefined) {
        updatedFields.push(`content_${loc}`);
        translationValues[`content_${loc}`] = entry.content;
      }
    }

    if (updatedFields.length === 0) {
      return wrapper.error(new BadRequestError("At least one field must be provided"));
    }

    const slug = title ? generateSlug(title) : undefined;
    const result = await this.command.updateColumn({
      imageMetadata: payload,
      category_id: payload.category_id,
      id, title, slug, summary, content, featured_image, translationValues, updatedFields,
    });

    if (result.err) {
      logger.error(ctx, "updateColumn", "Failed to update column", result.err);
      return wrapper.error(result.err);
    }

    const sourceChanged = ["title", "summary", "content"].some(key => payload[key] !== undefined && payload[key] !== column[key]);
    const overridesChanged = TRANSLATION_LOCALES.some(loc => ["title", "summary", "content"].some(key => translations?.[loc]?.[key] !== undefined && translations[loc][key] !== column[`${key}_${loc}`]));
    if (result.data.status === "published" && (sourceChanged || overridesChanged || column.translation_status !== "ready")) {
      await this._applyPublishedTranslation({
        id,
        actor_id,
        source: result.data,
        skipIfInFlight: true,
      });
    }

    logger.info(ctx, "updateColumn", "Column updated successfully", { id });
    return wrapper.data(result.data);
  }

  async deleteColumn(payload) {
    const { id, actor_id, actor_role } = payload;

    const columnExists = await this.query.findColumnExistsById(id);
    if (columnExists.err) {
      return wrapper.error(new NotFoundError("Column not found"));
    }

    const column = columnExists.data;
    if (!isEditorialLead(actor_role) && column.author_id !== actor_id) {
      return wrapper.error(new ForbiddenError("You are not allowed to delete this column"));
    }

    const result = await this.command.softDeleteColumn(id);
    if (result.err) {
      return wrapper.error(result.err);
    }

    logger.info(ctx, "deleteColumn", "Column soft deleted", { id });
    return wrapper.data(true);
  }

  async submitColumn(payload) {
    const { id, actor_id, actor_role } = payload;

    const columnExists = await this.query.findColumnExistsById(id);
    if (columnExists.err) {
      return wrapper.error(new NotFoundError("Column not found"));
    }

    const column = columnExists.data;
    if (!isEditorialLead(actor_role) && column.author_id !== actor_id) {
      return wrapper.error(new ForbiddenError("You are not allowed to submit this column"));
    }

    if (!["draft", "rejected"].includes(column.status)) {
      return wrapper.error(
        new BadRequestError(`Cannot submit column with status '${column.status}'`)
      );
    }

    const mediaError=await columnMediaError(this.db,column.category_id);
    if(mediaError)return wrapper.error(mediaError);

    const result = await this.command.updateColumnStatus({ id, status: "pending_approval" });
    if (result.err) {
      return wrapper.error(result.err);
    }

    logger.info(ctx, "submitColumn", "Column submitted for approval", { id });
    return wrapper.data(result.data);
  }

  async approveColumn(payload) {
    const { id, actor_id, actor_role, ip_address, user_agent } = payload;

    if (!isEditorialLead(actor_role)) {
      return wrapper.error(new ForbiddenError("Only superadmin can approve columns"));
    }

    const columnExists = await this.query.findColumnExistsById(id);
    if (columnExists.err) {
      return wrapper.error(new NotFoundError("Column not found"));
    }

    const column = columnExists.data;
    const mediaError=await columnMediaError(this.db,column.category_id);
    if(mediaError)return wrapper.error(mediaError);
    if (column.status !== "pending_approval") {
      return wrapper.error(
        new BadRequestError(`Cannot approve column with status '${column.status}'`)
      );
    }

    const result = await this.command.updateColumnReview({
      id,
      status: "published",
      rejection_reason: null,
      reviewed_by: actor_id,
      published_at: new Date(),
    });

    if (result.err) {
      return wrapper.error(result.err);
    }

    const translation = await this._applyPublishedTranslation({
      id,
      actor_id,
      source: column,
    });

    await this.writeAudit({
      user_id: actor_id,
      record_id: id,
      action: "PUBLISHED",
      article_title: column.title,
      old_data: { status: column.status, article_title: column.title },
      new_data: {
        status: "published",
        article_title: column.title,
        translation_status: translation.translation_status,
      },
      ip_address,
      user_agent,
    });

    logger.info(ctx, "approveColumn", "Column approved", {
      id,
      translation_status: translation.translation_status,
    });
    return wrapper.data({
      ...result.data,
      translation_status: translation.translation_status,
    });
  }

  async retryTranslate(payload) {
    const { id, actor_id, actor_role } = payload;

    const columnExists = await this.query.findColumnExistsById(id);
    if (columnExists.err) {
      return wrapper.error(new NotFoundError("Column not found"));
    }

    const column = columnExists.data;
    if (!isEditorialLead(actor_role) && column.author_id !== actor_id) {
      return wrapper.error(
        new ForbiddenError("You are not allowed to retry translation for this column")
      );
    }

    if (column.translation_status !== "failed") {
      return wrapper.error(
        new BadRequestError("Retry is only available when translation_status is failed")
      );
    }

    if (column.status !== "published") {
      return wrapper.error(
        new BadRequestError("Column must be published to translate")
      );
    }

    const enqueueResult = await enqueueColumnTranslation({
      db: this.db,
      columnId: id,
      requestedBy: actor_id,
      targetStatus: "published",
    });

    if (enqueueResult.error) {
      return wrapper.error(new BadRequestError(enqueueResult.error));
    }

    logger.info(ctx, "retryTranslate", "Translation re-queued", { id, jobId: enqueueResult.jobId });
    return wrapper.data({
      column_id: id,
      job_id: enqueueResult.jobId,
      translation_status: "pending",
    });
  }

  async rejectColumn(payload) {
    const { id, actor_id, actor_role, rejection_reason, ip_address, user_agent } = payload;

    if (!isEditorialLead(actor_role)) {
      return wrapper.error(new ForbiddenError("Only superadmin can reject columns"));
    }

    const columnExists = await this.query.findColumnExistsById(id);
    if (columnExists.err) {
      return wrapper.error(new NotFoundError("Column not found"));
    }

    const column = columnExists.data;
    if (column.status !== "pending_approval") {
      return wrapper.error(
        new BadRequestError(`Cannot reject column with status '${column.status}'`)
      );
    }

    const result = await this.command.updateColumnReview({
      id,
      status: "rejected",
      rejection_reason,
      reviewed_by: actor_id,
      published_at: null,
    });

    if (result.err) {
      return wrapper.error(result.err);
    }

    await this.writeAudit({
      user_id: actor_id,
      record_id: id,
      action: "REJECTED",
      article_title: column.title,
      old_data: { status: column.status, article_title: column.title },
      new_data: {
        status: "rejected",
        rejection_reason,
        article_title: column.title,
      },
      ip_address,
      user_agent,
    });

    logger.info(ctx, "rejectColumn", "Column rejected", { id });
    return wrapper.data(result.data);
  }

  async saveColumn(payload) {
    const { id: column_id, user_id } = payload;

    const columnExists = await this.query.findColumnExistsById(column_id);
    if (columnExists.err) {
      return wrapper.error(new NotFoundError("Column not found"));
    }
    if (columnExists.data.status !== "published") {
      return wrapper.error(new BadRequestError("Only published columns can be saved"));
    }
    if (columnExists.data.translation_status !== "ready") {
      return wrapper.error(new BadRequestError("Column translations are not ready"));
    }

    const savedRecord = await this.query.findSavedRecord(user_id, column_id);
    if (!savedRecord.err) {
      return wrapper.error(new ConflictError("Column already saved"));
    }

    const result = await this.command.insertSavedColumn({ user_id, column_id });
    if (result.err) {
      return wrapper.error(result.err);
    }

    return wrapper.data(true);
  }

  async unsaveColumn(payload) {
    const { id: column_id, user_id } = payload;

    const savedRecord = await this.query.findSavedRecord(user_id, column_id);
    if (savedRecord.err) {
      return wrapper.error(new NotFoundError("Saved column not found"));
    }

    const result = await this.command.deleteSavedColumn({ user_id, column_id });
    if (result.err) {
      return wrapper.error(result.err);
    }

    return wrapper.data(true);
  }

  async shareColumn(payload) {
    const { id: column_id, user_id, platform } = payload;

    const columnExists = await this.query.findColumnExistsById(column_id);
    if (columnExists.err) {
      return wrapper.error(new NotFoundError("Column not found"));
    }
    if (columnExists.data.status !== "published") {
      return wrapper.error(new BadRequestError("Only published columns can be shared"));
    }
    if (columnExists.data.translation_status !== "ready") {
      return wrapper.error(new BadRequestError("Column translations are not ready"));
    }

    const shareId = uuidv4();
    const result = await this.command.insertColumnShare({
      id: shareId,
      column_id,
      user_id: user_id || null,
      platform,
    });
    if (result.err) {
      return wrapper.error(result.err);
    }

    const countResult = await this.query.countColumnShares(column_id);
    return wrapper.data({ share_count: countResult.err ? null : countResult.data });
  }

  async recordColumnView(payload) {
    const { id: column_id, user_id, ip_address } = payload;

    const columnExists = await this.query.findColumnExistsById(column_id);
    if (columnExists.err) {
      return wrapper.error(new NotFoundError("Column not found"));
    }
    if (columnExists.data.status !== "published") {
      return wrapper.error(new BadRequestError("Only published columns can be viewed"));
    }
    if (columnExists.data.translation_status !== "ready") {
      return wrapper.error(new BadRequestError("Column translations are not ready"));
    }

    const viewId = uuidv4();
    const result = await this.command.insertColumnView({
      id: viewId,
      column_id,
      user_id: user_id || null,
      ip_address: ip_address || null,
    });
    if (result.err) {
      return wrapper.error(result.err);
    }

    const countResult = await this.query.countColumnViews(column_id);
    return wrapper.data({ view_count: countResult.err ? null : countResult.data });
  }

  async createComment(payload) {
    const { column_id, user_id, content } = payload;
    const parent_id = payload.parent_id || null;

    const columnExists = await this.query.findColumnExistsById(column_id);
    if (columnExists.err) {
      return wrapper.error(new NotFoundError("Column not found"));
    }
    if (columnExists.data.status !== "published") {
      return wrapper.error(new BadRequestError("Only published columns can be commented on"));
    }
    if (columnExists.data.translation_status !== "ready") {
      return wrapper.error(new BadRequestError("Column translations are not ready"));
    }

    if (parent_id) {
      const parentExists = await this.query.findCommentExistsById(parent_id, column_id);
      if (parentExists.err) {
        return wrapper.error(new BadRequestError("Parent comment not found"));
      }
    }

    const id = uuidv4();
    const result = await this.command.insertComment({
      id,
      column_id,
      user_id,
      content,
      parent_id,
    });
    if (result.err) {
      return wrapper.error(result.err);
    }

    logger.info(ctx, "createComment", "Comment created", { id, column_id, parent_id });
    return wrapper.data(result.data);
  }

  async deleteComment(payload) {
    const { column_id, comment_id, actor_id, actor_role } = payload;

    const commentExists = await this.query.findCommentExistsById(comment_id, column_id);
    if (commentExists.err) {
      return wrapper.error(new NotFoundError("Comment not found"));
    }

    const columnExists = await this.query.findColumnExistsById(column_id);
    if (columnExists.err) {
      return wrapper.error(new NotFoundError("Column not found"));
    }

    const actorId = actor_id ? String(actor_id) : "";
    const commentAuthorId = commentExists.data.user_id
      ? String(commentExists.data.user_id)
      : "";
    const columnAuthorId = columnExists.data.author_id
      ? String(columnExists.data.author_id)
      : "";
    const role = typeof actor_role === "string" ? actor_role.trim().toLowerCase() : "";

    // Registered default role is visitor — they may comment, but never delete.
    if (!role || role === "visitor") {
      return wrapper.error(
        new ForbiddenError("Visitors are not allowed to delete comments")
      );
    }

    const isCommentOwner = Boolean(actorId) && actorId === commentAuthorId;
    const isColumnAuthor = Boolean(actorId) && actorId === columnAuthorId;
    const isSuperadmin = isEditorialLead(role);

    if (!isCommentOwner && !isColumnAuthor && !isSuperadmin) {
      logger.info(ctx, "deleteComment", "Delete denied", {
        comment_id,
        actor_id: actorId,
        comment_author_id: commentAuthorId,
        column_author_id: columnAuthorId,
        actor_role: role,
      });
      return wrapper.error(
        new ForbiddenError(
          "Only the comment owner, column author, or superadmin can delete this comment"
        )
      );
    }

    const result = await this.command.softDeleteComment(comment_id);
    if (result.err) {
      return wrapper.error(result.err);
    }

    logger.info(ctx, "deleteComment", "Comment deleted", {
      comment_id,
      by: isSuperadmin ? "superadmin" : isColumnAuthor ? "column_author" : "comment_owner",
    });
    return wrapper.data(true);
  }
}

module.exports = ColumnCommandDomain;
