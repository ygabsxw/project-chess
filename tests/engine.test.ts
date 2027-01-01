import test from 'node:test'
import assert from 'node:assert/strict'
import {parseInfo} from '../src/domain/engine'
test('UCI normaliza pontuação e mate para as brancas e ignora limites',()=>{
 const line='info depth 16 multipv 1 score cp 123 nodes 234 pv e7e5 g1f3'
 assert.deepEqual(parseInfo(line,'b')?.line.score,{cp:-123})
 assert.deepEqual(parseInfo(line.replace('cp 123','mate -2'),'b')?.line.score,{mate:2})
 assert.equal(parseInfo(line.replace('nodes','lowerbound nodes'),'w'),undefined)
})
