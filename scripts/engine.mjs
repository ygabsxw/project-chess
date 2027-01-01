import {mkdirSync,copyFileSync,readFileSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
mkdirSync('public/engine',{recursive:true})
const prefix='stockfish-19-lite-single'
for(const [ext,hash] of Object.entries({
 js:'2ecba87750dc4dbd47085c1975610980f0cedba87ebab2e47a91f43ba5c3404c',
 wasm:'ee4f115bdb2d32cadf96cada104a05b5ec257d7ad6f57582190b49bc71f096de'
})){
 const file=prefix+'.'+ext
 const bytes=readFileSync('node_modules/stockfish/bin/'+file)
 if(createHash('sha256').update(bytes).digest('hex')!==hash)throw Error('Distribuição do motor inesperada')
 writeFileSync('public/engine/'+file,bytes)
}
copyFileSync('node_modules/stockfish/Copying.txt','public/engine/GPL.txt')
