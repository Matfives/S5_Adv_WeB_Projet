const repo = require('./user.repository');
const { accountInput, problem } = require('../../config/accounts');

function userId(req) {
  const value = req.params.id;
  if (!/^[1-9]\d*$/.test(value) || Number(value) > 2147483647) throw problem(400, 'Invalid user ID.');
  return Number(value);
}

async function getUsers(req, res) {
  res.json(await repo.getAllUsers());
}

async function getUser(req, res) {
  const user = await repo.getUserById(userId(req));
  if (!user) throw problem(404, 'User not found.');
  res.json(user);
}

async function createUser(req, res) {
  const input = await accountInput(req.body || {});
  res.status(201).json(await repo.createUser(input));
}

async function updateUser(req, res) {
  const id = userId(req);
  const input = await accountInput(req.body || {}, true);
  res.json(await repo.changeUser(id, input));
}

async function deleteUser(req, res) {
  await repo.changeUser(userId(req), null);
  res.status(204).end();
}

module.exports = { getUsers, getUser, createUser, updateUser, deleteUser };
