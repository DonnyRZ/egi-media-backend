const Query = require("./query");
const wrapper = require("../../../../helpers/utils/wrapper");
const { InternalServerError, NotFoundError } = require("../../../../helpers/errors");

const DEFAULT_LOCALE = "id";
const TRANSLATION_LOCALES = ["en", "uz"];

const getAvailableLocales = (row) => {
  const locales = [DEFAULT_LOCALE];
  for (const loc of TRANSLATION_LOCALES) {
    if (row[`name_${loc}`]) locales.push(loc);
  }
  return locales;
};

const resolveLocale = (requested, available) =>
  available.includes(requested) ? requested : DEFAULT_LOCALE;

const pickLocalized = (row, field, locale) => {
  if (locale === DEFAULT_LOCALE) return row[field];
  const value = row[`${field}_${locale}`];
  return value !== undefined && value !== null && value !== "" ? value : row[field];
};

class CategoryQueryDomain {
  constructor(db) {
    this.query = new Query(db);
  }

  mapListItem(row, requestedLocale) {
    const available = getAvailableLocales(row);
    const locale = resolveLocale(requestedLocale, available);
    return {
      id: row.id,
      locale,
      available_locales: available,
      name: pickLocalized(row, "name", locale),
      slug: pickLocalized(row, "slug", locale),
      description: pickLocalized(row, "description", locale) || null,
      article_count: row.article_count ?? 0,
      created_at: row.created_at,
      updated_at: row.updated_at,
    };
  }

  mapDetail(row, requestedLocale = DEFAULT_LOCALE) {
    const available = getAvailableLocales(row);
    const locale = resolveLocale(requestedLocale, available);

    const translations = {
      id: {
        name: row.name,
        slug: row.slug,
        description: row.description || null,
      },
    };
    for (const loc of TRANSLATION_LOCALES) {
      if (!available.includes(loc)) continue;
      translations[loc] = {
        name: row[`name_${loc}`],
        slug: row[`slug_${loc}`] || null,
        description: row[`description_${loc}`] || null,
      };
    }

    return {
      id: row.id,
      default_locale: DEFAULT_LOCALE,
      locale,
      requested_locale: requestedLocale,
      available_locales: available,
      name: pickLocalized(row, "name", locale),
      slug: pickLocalized(row, "slug", locale),
      description: pickLocalized(row, "description", locale) || null,
      translations,
      created_at: row.created_at,
      updated_at: row.updated_at,
    };
  }

  async listCategories(payload) {
    return this.readCategories(payload, false);
  }

  async listCmsCategories(payload) {
    return this.readCategories(payload, true);
  }

  async readCategories(payload, editorial) {
    const requestedLocale = payload.lang || DEFAULT_LOCALE;
    const { rows, count } = await this.query.findMany(payload, { editorial });
    if (!rows || !count) {
      return wrapper.error(new InternalServerError("Unable to retrieve categories"));
    }

    const total = count.rows[0]?.total || 0;
    const items = rows.rows.map((row) => this.mapListItem(row, requestedLocale));

    return wrapper.paginationData(items, {
      page: payload.page,
      limit: payload.limit,
      total,
      total_pages: Math.ceil(total / payload.limit),
    });
  }

  async getCategory({ id, lang }) {
    const requestedLocale = lang || DEFAULT_LOCALE;
    const uuidPattern =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    const result = uuidPattern.test(id)
      ? await this.query.findOneById(id)
      : await this.query.findOneBySlug(id);
    if (!result) {
      return wrapper.error(new InternalServerError("Unable to retrieve category"));
    }
    if (result.rows.length === 0) {
      return wrapper.error(new NotFoundError("Category not found"));
    }
    return wrapper.data(this.mapDetail(result.rows[0], requestedLocale));
  }

  async getCategoryTranslationState({ id }) {
    const result = await this.query.findTranslationStateDetail(id);
    if (!result) return wrapper.error(new InternalServerError("Unable to retrieve category translations"));
    if (!result.rows.length) return wrapper.error(new NotFoundError("Category not found"));

    const category = result.rows[0];
    const translations = {};
    const locales = {};
    for (const locale of TRANSLATION_LOCALES) {
      const row = result.rows.find((entry) => entry.locale === locale);
      translations[locale] = {
        name: category[`name_${locale}`] || "",
        description: category[`description_${locale}`] || "",
      };
      locales[locale] = {
        status: row?.status || "none",
        last_error: row?.last_error || null,
        name_origin: row?.name_origin || null,
        description_origin: row?.description_origin || null,
        updated_at: row?.translation_updated_at || null,
      };
    }
    return wrapper.data({ category_id: category.id, translations, locales });
  }
}

module.exports = CategoryQueryDomain;
