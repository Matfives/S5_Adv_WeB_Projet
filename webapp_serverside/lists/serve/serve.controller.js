const repository = require('./serve.repository');

function positiveId(value) {
  if (typeof value === 'string' && /^[1-9]\d*$/.test(value)) value = Number(value);
  return Number.isInteger(value) && value > 0 && value <= 2147483647;
}

function readPair(input, res) {
  const { staffId, customerId } = input || {};
  if (!positiveId(staffId) || !positiveId(customerId) || Number(staffId) === Number(customerId)) {
    res.status(400).json({ error: 'Choose two different users with positive integer IDs.' });
    return null;
  }
  return { staffId: Number(staffId), customerId: Number(customerId) };
}

function missing(res) {
  return res.status(404).json({ error: 'Service assignment not found.' });
}

// Express 5 forwards rejected promises to the shared error handler.
async function list(req, res) {
  res.json(await repository.list());
}

async function options(req, res) {
  res.json(await repository.options());
}

async function myTeam(req, res) {
  res.json(await repository.myTeam(req.user.user_id));
}

async function show(req, res) {
  const pair = readPair(req.params, res);
  if (!pair) return;
  const assignment = await repository.find(pair);
  if (!assignment) return missing(res);
  res.json(assignment);
}

async function save(req, res, current) {
  const nextPair = readPair(req.body, res);
  if (!nextPair) return;
  const result = await repository.save(nextPair, current);
  if (result.missing) return missing(res);
  if (result.invalid) {
    return res.status(400).json({ error: 'Select an existing delivery staff member and an existing customer.' });
  }
  res.status(current ? 200 : 201).json(result.assignment);
}

function create(req, res) {
  return save(req, res, null);
}

function replace(req, res) {
  const current = readPair(req.params, res);
  if (current) return save(req, res, current);
}

async function remove(req, res) {
  const pair = readPair(req.params, res);
  if (!pair) return;
  if (!await repository.remove(pair)) return missing(res);
  res.status(204).end();
}

module.exports = { list, options, myTeam, show, create, replace, remove };
