import { isDeepStrictEqual } from 'node:util';
import mongoose from 'mongoose';
import mingo from 'mingo';

const { Query, Aggregator, update } = mingo;
const { EJSON, ObjectId } = mongoose.mongo.BSON;
function plain(value) {
  if (!value || typeof value !== 'object' || value instanceof Date || value instanceof RegExp || value._bsontype) return value;
  if (typeof value.toBSON === 'function') return plain(value.toBSON());
  if (Array.isArray(value)) return value.map(plain);
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, plain(item)]));
}
const encode = value => EJSON.stringify(plain(value), { relaxed: false });
const decode = value => EJSON.deserialize(typeof value === 'string' ? JSON.parse(value) : value, { relaxed: true });
const copy = value => decode(encode(value));
const idKey = id => (typeof id === 'string' ? 's:' : 'o:') + String(id);
const duplicate = () => Object.assign(new Error('This record already exists.'), { code: 11000 });
const get = (document, path) => path.split('.').reduce((value, key) => value?.[key], document);

function cursor(load) {
  let pending;
  let position = 0;
  const rows = () => pending ||= Promise.resolve().then(load);
  return {
    toArray: rows,
    next: async () => (await rows())[position++] ?? null,
    close: async () => {},
    async *[Symbol.asyncIterator]() {
      const items = await rows();
      while (position < items.length) yield items[position++];
    }
  };
}

function searchFilter(filter, document) {
  const { $text, ...criteria } = filter;
  if ($text) {
    const terms = $text.$search.toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
    const words = [document.name, document.make, document.model].join(' ').toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
    if (!terms.some(term => words.includes(term))) return false;
  }
  return new Query(criteria).test(document);
}

function queryDocuments(documents, filter, options = {}) {
  const query = filter.$text ? null : new Query(filter);
  let result = documents.filter(document => query ? query.test(document) : searchFilter(filter, document));
  if (options.sort) result = new Aggregator([{ $sort: options.sort }]).run(result);
  if (options.skip) result = result.slice(options.skip);
  if (options.limit) result = result.slice(0, Math.abs(options.limit));
  return result;
}

function present(document, projection) {
  return document && projection && Object.keys(projection).length
    ? new Aggregator([{ $project: projection }]).run([document])[0]
    : document;
}

function geoNear(documents, spec) {
  const toRadians = degrees => degrees * Math.PI / 180;
  const [longitude, latitude] = spec.near.coordinates;
  return documents.filter(item => searchFilter(spec.query || {}, item)).flatMap(document => {
    const coordinates = get(document, spec.key)?.coordinates;
    if (coordinates?.length !== 2) return [];
    const [lng, lat] = coordinates;
    const term = Math.sin(toRadians(lat - latitude) / 2) ** 2 +
      Math.cos(toRadians(latitude)) * Math.cos(toRadians(lat)) * Math.sin(toRadians(lng - longitude) / 2) ** 2;
    const distance = 6378100 * 2 * Math.asin(Math.sqrt(Math.min(1, term)));
    return distance <= spec.maxDistance ? [{ ...document, [spec.distanceField]: distance }] : [];
  }).sort((a, b) => a[spec.distanceField] - b[spec.distanceField]);
}

function baseForUpsert(filter) {
  const value = {};
  for (const [key, field] of Object.entries(filter)) {
    if (key.startsWith('$') || (field && typeof field === 'object' &&
        Object.getPrototypeOf(field) === Object.prototype && Object.keys(field).some(name => name.startsWith('$')))) continue;
    if (key === '_id') value._id = field;
    else update(value, { $set: { [key]: field } });
  }
  value._id ||= new ObjectId();
  return value;
}

function normalizeUpdate(document, filter, modifier, arrayFilters) {
  const rules = [...(arrayFilters || [])];
  const output = {};
  for (const [operator, fields] of Object.entries(modifier)) {
    output[operator] = {};
    for (const [path, value] of Object.entries(fields)) {
      if (!path.includes('.$.')) {
        output[operator][path] = value;
        continue;
      }
      const prefix = path.split('.$.')[0];
      const match = filter[prefix]?.$elemMatch;
      const children = Object.entries(filter).filter(([key]) => key.startsWith(prefix + '.'));
      const items = get(document, prefix);
      const index = Array.isArray(items) ? items.findIndex(item =>
        match ? new Query(match).test(item) : children.every(([key, field]) => new Query({ [key.slice(prefix.length + 1)]: field }).test(item))
      ) : -1;
      if (index >= 0) output[operator][path.replace('.$.', '.' + index + '.')] = value;
    }
  }
  update(document, plain(output), rules);
}

export class MySqlCollection {
  constructor(database, name) {
    this.database = database;
    this.name = name;
    this.collectionName = name;
    this.indexes = [];
  }

  async documents(connection, filter) {
    const id = filter?._id;
    const exactId = typeof id === 'string' || id instanceof ObjectId;
    const [rows] = exactId
      ? await connection.execute('SELECT document FROM application_documents WHERE collection_name = ? AND document_id = ?', [this.name, idKey(id)])
      : await connection.execute('SELECT document FROM application_documents WHERE collection_name = ?', [this.name]);
    const expiry = this.indexes.find(index => index.expireAfterSeconds === 0);
    return rows.map(row => decode(row.document)).filter(document => !expiry || !(get(document, Object.keys(expiry.keys)[0]) <= new Date()));
  }

  createIndex(keys, options = {}) {
    const name = options.name || Object.entries(keys).map(([key, value]) => key + '_' + value).join('_');
    if (!this.indexes.some(index => index.name === name)) this.indexes.push({ ...options, keys, name });
    return Promise.resolve(name);
  }

  listIndexes() {
    return cursor(async () => this.indexes.map(({ keys, ...options }) => ({ key: keys, ...options })));
  }

  async assertUnique(document, documents) {
    for (const index of this.indexes) {
      if (!index.unique || (index.partialFilterExpression && !searchFilter(index.partialFilterExpression, document))) continue;
      const fields = Object.keys(index.keys);
      if (index.sparse && fields.every(field => get(document, field) === undefined)) continue;
      const values = fields.map(field => get(document, field) ?? null);
      if (documents.some(item => idKey(item._id) !== idKey(document._id) &&
          (!index.partialFilterExpression || searchFilter(index.partialFilterExpression, item)) &&
          (!index.sparse || fields.some(field => get(item, field) !== undefined)) &&
          fields.every((field, position) => isDeepStrictEqual(get(item, field) ?? null, values[position])))) throw duplicate();
    }
  }

  find(filter = {}, options = {}) {
    return cursor(() => this.database.read(options, async connection =>
      queryDocuments(await this.documents(connection, filter), filter, options).map(document => present(document, options.projection))));
  }

  async findOne(filter, options = {}) {
    return this.find(filter, { ...options, limit: 1 }).next();
  }

  async countDocuments(filter = {}, options = {}) {
    return (await this.find(filter, options).toArray()).length;
  }

  async estimatedDocumentCount(options = {}) {
    return this.countDocuments({}, options);
  }

  async distinct(path, filter = {}, options = {}) {
    const result = new Map();
    for (const document of await this.find(filter, options).toArray()) {
      const value = get(document, path);
      for (const item of Array.isArray(value) ? value : [value]) if (item !== undefined) result.set(encode(item), item);
    }
    return [...result.values()];
  }

  aggregate(pipeline = [], options = {}) {
    return cursor(() => this.database.read(options, async connection => {
      let documents = await this.documents(connection);
      let stages = pipeline;
      if (stages[0]?.$geoNear) {
        documents = geoNear(documents, stages[0].$geoNear);
        stages = stages.slice(1);
      }
      const sources = new Map([[this.name, documents]]);
      for (const stage of stages) {
        const name = stage.$lookup?.from || stage.$unionWith?.coll || (typeof stage.$unionWith === 'string' ? stage.$unionWith : null);
        if (name && !sources.has(name)) sources.set(name, await this.database.collection(name).documents(connection));
      }
      return new Aggregator(stages, { collectionResolver: name => sources.get(name) || [] }).run(documents);
    }));
  }

  async writeDocument(connection, document, insert) {
    try {
      if (insert) await connection.execute('INSERT INTO application_documents (collection_name, document_id, document) VALUES (?, ?, ?)', [this.name, idKey(document._id), encode(document)]);
      else await connection.execute('UPDATE application_documents SET document = ? WHERE collection_name = ? AND document_id = ?', [encode(document), this.name, idKey(document._id)]);
    } catch (error) {
      if (error.code === 'ER_DUP_ENTRY') throw duplicate();
      throw error;
    }
  }

  async insertOne(document, options = {}) {
    const result = await this.insertMany([document], options);
    return { acknowledged: true, insertedId: result.insertedIds[0] };
  }

  async insertMany(documents, options = {}) {
    return this.database.write(options, async connection => {
      const stored = await this.documents(connection);
      const insertedIds = {};
      for (const [index, document] of documents.entries()) {
        document._id ||= new ObjectId();
        await this.assertUnique(document, stored);
        await this.writeDocument(connection, document, true);
        stored.push(document);
        insertedIds[index] = document._id;
      }
      return { acknowledged: true, insertedCount: documents.length, insertedIds };
    });
  }

  async modify(filter, modifier, options, { many = false, replacement = false, returnDocument = false } = {}) {
    return this.database.write(options, async connection => {
      const documents = await this.documents(connection);
      const matches = queryDocuments(documents, filter, { sort: options.sort, limit: many ? undefined : 1 });
      const insert = !matches.length && options.upsert;
      const selected = insert ? [baseForUpsert(filter)] : matches;
      let changed = 0;
      let before;
      let after;
      const { $setOnInsert, ...modifiers } = modifier;
      for (const original of selected) {
        let next = replacement ? { ...modifier, _id: original._id } : copy(original);
        if (Array.isArray(modifier)) next = new Aggregator(plain(modifier)).run([next])[0];
        else if (!replacement) {
          if (insert && $setOnInsert) {
            const { _id, ...defaults } = $setOnInsert;
            if (_id !== undefined) next._id = _id;
            update(next, { $set: defaults });
          }
          normalizeUpdate(next, filter, modifiers, options.arrayFilters);
        }
        if (idKey(next._id) !== idKey(original._id) && !insert) throw new Error('Cannot change a record identifier.');
        await this.assertUnique(next, documents);
        before = insert ? null : original;
        after = next;
        if (insert || !isDeepStrictEqual(next, original)) {
          changed++;
          await this.writeDocument(connection, next, insert);
          if (!insert) documents[documents.indexOf(original)] = next;
        }
      }
      if (returnDocument) {
        const value = present((options.returnDocument === 'after' ? after : before) || null, options.projection);
        return options.includeResultMetadata ? { ok: 1, value, lastErrorObject: { updatedExisting: !!matches.length, ...(insert ? { upserted: after._id } : {}) } } : value;
      }
      return { acknowledged: true, matchedCount: matches.length, modifiedCount: insert ? 0 : changed, upsertedCount: insert ? 1 : 0, upsertedId: insert ? after._id : null };
    });
  }

  updateOne(filter, modifier, options = {}) { return this.modify(filter, modifier, options); }
  updateMany(filter, modifier, options = {}) { return this.modify(filter, modifier, options, { many: true }); }
  replaceOne(filter, modifier, options = {}) { return this.modify(filter, modifier, options, { replacement: true }); }
  findOneAndUpdate(filter, modifier, options = {}) { return this.modify(filter, modifier, options, { returnDocument: true }); }
  findOneAndReplace(filter, modifier, options = {}) { return this.modify(filter, modifier, options, { replacement: true, returnDocument: true }); }

  async remove(filter, options, many, returnDocument) {
    return this.database.write(options, async connection => {
      const matches = queryDocuments(await this.documents(connection, filter), filter, { sort: options.sort, limit: many ? undefined : 1 });
      for (const document of matches) await connection.execute('DELETE FROM application_documents WHERE collection_name = ? AND document_id = ?', [this.name, idKey(document._id)]);
      if (returnDocument) {
        const value = present(matches[0] || null, options.projection);
        return options.includeResultMetadata ? { ok: 1, value } : value;
      }
      return { acknowledged: true, deletedCount: matches.length };
    });
  }

  deleteOne(filter, options = {}) { return this.remove(filter, options, false, false); }
  deleteMany(filter, options = {}) { return this.remove(filter, options, true, false); }
  findOneAndDelete(filter, options = {}) { return this.remove(filter, options, false, true); }
}
