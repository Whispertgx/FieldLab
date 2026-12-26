'use strict'

// Reproduce the browser's probe exports without a browser or npm install.
const fs = require('node:fs')
const path = require('node:path')
const Modes = require('./experiments/modes')
const Fresnel = require('./experiments/fresnel')

function cavityCsv() {
  const modes = [[1, 1], [2, 1], [1, 2], [2, 2]]
  const traces = modes.map(([m, n]) => Modes.cavity(m, n).trace)
  const rows = ['step,time_ns,Ez_11,Ez_21,Ez_12,Ez_22']
  for (let i = 0; i < traces[0].length; i++) {
    const step = i + 1
    rows.push([step, step * 0.68 / 299.792458, ...traces.map(t => t[i])].join(','))
  }
  return rows.join('\n') + '\n'
}

function main(args) {
  const usage = 'Usage: node examples.js [output-directory] [eps_r]\n' +
    'Defaults: samples, eps_r = 4 (range 1–9). Existing CSV files are preserved.'
  if (args[0] === '--help' || args[0] === '-h') return console.log(usage)
  const [directory = 'samples', value = '4'] = args
  const eps = Number(value)
  if (!directory || directory.startsWith('-') || args.length > 2 ||
      !Number.isFinite(eps) || eps < 1 || eps > 9) throw Error(usage)

  const files = ['cavity.csv', 'fresnel.csv'].map(name => path.join(directory, name))
  const existing = files.find(file => fs.existsSync(file))
  if (existing) throw Error('File already exists: ' + existing + '. Choose a new output directory.')
  const data = [cavityCsv(), Fresnel.csv(Fresnel.scan(eps))]
  fs.mkdirSync(directory, {recursive: true})
  // Reserve both paths exclusively before writing either waveform.
  const handles = []
  try {
    for (const file of files) handles.push(fs.openSync(file, 'wx'))
    handles.forEach((fd, i) => fs.writeFileSync(fd, data[i]))
  } catch (error) {
    for (const fd of handles) fs.closeSync(fd)
    handles.forEach((_, i) => fs.unlinkSync(files[i]))
    throw error
  }
  for (const fd of handles) fs.closeSync(fd)
  console.log(files.join('\n'))
}

if (require.main === module) {
  try {
    main(process.argv.slice(2))
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
