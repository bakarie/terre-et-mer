// Ouvre le jeu compilé dans un vrai navigateur, prend deux images et joue le sort Lightning Strike.
import {createServer} from 'node:http'
import {readFile,mkdir} from 'node:fs/promises'
import {extname,join} from 'node:path'
import {chromium} from 'playwright-core'

const canal=process.env.CANAL??'chrome',limite=+(process.env.LIMITE??30000),racine=process.cwd(),debut=Date.now()
const dire=(...t)=>console.log(`[${((Date.now()-debut)/1000).toFixed(0)} s]`,...t)
const types={'.html':'text/html','.js':'text/javascript','.webp':'image/webp','.json':'application/json'}
const serveur=createServer(async(q,r)=>{
  const nom=new URL(q.url,'http://x').pathname.slice(1)||'index.html'
  try{
    if(!/^[\w.-]+$/.test(nom))throw 0
    const corps=await readFile(join(racine,nom))
    r.writeHead(200,{'content-type':types[extname(nom)]??'application/octet-stream'}).end(corps)
  }catch{r.writeHead(404).end()}
}).listen(0,'127.0.0.1')
await new Promise(r=>serveur.once('listening',r))
const base='http://127.0.0.1:'+serveur.address().port+'/'
await mkdir('images',{recursive:true})
const options=process.platform==='linux'?['--enable-unsafe-webgpu','--enable-features=Vulkan','--use-webgpu-adapter=swiftshader']:['--enable-unsafe-webgpu','--ignore-gpu-blocklist']
const navigateur=await chromium.launch({channel:canal,headless:true,args:options})
let etape='ouverture'
try{
  const page=await navigateur.newPage({viewport:{width:1280,height:800}}),erreurs=[]
  page.setDefaultTimeout(limite)
  page.on('pageerror',e=>erreurs.push(e.message.slice(0,300)))
  page.on('console',m=>{if(m.type()==='error'&&!/Failed to load resource/.test(m.text()))erreurs.push(m.text().slice(0,300))})
  // L'icône d'onglet est demandée d'office par le navigateur, le jeu n'en a pas.
  page.on('response',r=>{if(r.status()>=400){dire('absent',r.status(),new URL(r.url()).pathname);if(!r.url().endsWith('/favicon.ico'))erreurs.push('absent '+r.url())}})
  await page.goto(base+'index.html?qualite=faible&meteo=clair&heure=nuit&saison=ete'+(process.env.PLUS??''))
  dire('carte',JSON.stringify(await page.evaluate(async()=>{
    const a=await navigator.gpu?.requestAdapter()
    return a?{vendeur:a.info.vendor,architecture:a.info.architecture,description:a.info.description,secours:a.info.isFallbackAdapter}:'aucune'
  })))
  etape='chargement'
  await page.waitForSelector('#land[data-backend=webgpu]',{timeout:600000}).catch(async e=>{
    dire('page',(await page.textContent('#loading').catch(()=>'')).replace(/\s+/g,' ').slice(0,300),erreurs)
    throw e
  })
  dire('jeu ouvert')
  await page.waitForTimeout(8000)
  dire('FPS',await page.getAttribute('#land','data-fps'))
  await page.screenshot({path:'images/nuit.png',timeout:120000})
  const vie=n=>page.waitForFunction(v=>{
    const l=document.querySelectorAll('#sigils div:not([hidden]) span')
    return l.length===5&&[...l].every(e=>e.textContent===v+' PV')
  },n)
  etape='entraînement'
  await page.keyboard.press('Shift+f')
  await page.click('#stormTrial')
  await vie(96)
  for(const t of [0,4000]){
    await page.waitForTimeout(t)
    await page.screenshot({path:'images/pont-'+t/1000+'.png',timeout:120000})
  }
  if(process.env.PONT){
    const etat=()=>page.evaluate(()=>{const v=__v,c=v.renderer.drawingPipeline.street;return JSON.stringify({
      oeil:c.matrixWorld.elements.slice(12,15),proj:c.projectionMatrix.elements,tri:v.n.slice(-3),bilan:v.api.peintes?.bilan,
      pieces:v.city.recipes.filter(e=>/Pont|Courtine|Palier|Guet/.test(e.name)).map(e=>[e.name,e.near.root.visible,e.near.active.length,e.near.passes,e.near.amas?.length??-1,
        e.near.root.children.length,[Math.round(e.sites[0].p.x),Math.round(e.sites[0].p.z)]])})})
    dire('repos',await etat())
    await page.evaluate(()=>{__v.api.occlusion=false})
    await page.waitForTimeout(3000)
    dire('sans occlusion',await etat())
    await page.screenshot({path:'images/sans-occlusion.png',timeout:120000})
    await page.evaluate(()=>{__v.api.occlusion=true})
    await page.waitForTimeout(3000)
    await page.screenshot({path:'images/occlusion-remise.png',timeout:120000})
dire('images du pont prises');throw Error('arrêt voulu')}
  for(const [k,reste] of [64,32].entries()){
    etape='éclair '+(k+1)
    await page.waitForSelector('#strike:enabled')
    await page.keyboard.press('l')
    await vie(reste)
    dire(etape,'touche les cinq cibles')
  }
  etape='victoire'
  await page.waitForSelector('#strike:enabled')
  await page.keyboard.press('l')
  await page.locator('#v-toast').filter({hasText:/Victoire/}).waitFor()
  dire('victoire',await page.textContent('#v-toast'))
  await page.screenshot({path:'images/eclair.png',timeout:120000})
  // La suite qui a dépassé son délai sur le PC : trois cibles vaincues à l'épée, « +40 XP ».
  etape='investir à l’épée'
  await page.keyboard.press('Shift+f')
  await page.click('.branch[data-id="12"] .path')
  await page.fill('#investment','100')
  await page.click('#invest')
  await page.click('#stormTrial')
  await vie(96)
  etape='sorts de l’épée'
  await page.keyboard.press('Digit6')
  await vie(8)
  await page.waitForTimeout(600)
  await page.click('#v-belt [data-cast="3"]')
  await page.locator('#trial span').filter({hasText:'+40 XP'}).waitFor()
  dire('+40 XP reçus')
  if(erreurs.length)throw Error('erreurs de page · '+erreurs.join(' | '))
  dire('RÉUSSI')
}catch(e){
  dire('ÉCHEC à l’étape',etape,'·',e.message.split('\n')[0])
  process.exitCode=1
}finally{await navigateur.close();serveur.close()}
