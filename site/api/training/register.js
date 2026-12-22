// Gives an app install a random ID and a token for sharing silent-dictation clips.
// No account or email is involved: the ID is the only thing that ties clips together.
const crypto = require('crypto')
const { json, sign, handle } = require('../_lib')

module.exports = handle(async (req, res) => {
  if (req.method !== 'POST') return json(res, 405, { error: 'Use POST.' })
  const installId = crypto.randomUUID()
  json(res, 200, { installId, token: sign({ kind: 'install', id: installId, iat: Date.now() }) })
})
