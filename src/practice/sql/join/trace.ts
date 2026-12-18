// Recognise only the joins this lesson can explain faithfully.
export function describeJoin(sql: string){
 const clean=sql.trim().replace(/;\s*$/,'').toLowerCase()
 const match=clean.match(/^select\s+([^;]+?)\s+from\s+orders(?:\s+(?:as\s+)?([a-z_]\w*))??\s+(left(?:\s+outer)?|inner)?\s*join\s+payment_attempts(?:\s+(?:as\s+)?([a-z_]\w*))??\s+(using\s*\(\s*order_id\s*\)|on\s+([a-z_]\w*)\.order_id\s*=\s*([a-z_]\w*)\.order_id)([\s\S]*)$/)
 if(!match)return null
 const [,select,a='orders',kind='',b='payment_attempts',condition,c,d,tail]=match
 if([a,b].some(x=>['left','inner','right','outer','full','cross','natural','join','as','on','using'].includes(x)))return null
 if(a===b||(!condition.startsWith('using')&&!((a===c&&b===d)||(a===d&&b===c))))return null
 const projections=select.split(',').map(s=>s.trim())
 const count=projections.filter(x=>x.startsWith('count'))
 if(count.length>1)return null
 const name=(s: string)=>s.replace(/\s+(?:as\s+)?[a-z_]\w*$/,'')
 const orderCols=[a+'.order_id','order_id',a+'.amount','amount']
 const plain=[...orderCols,b+'.order_id',b+'.attempt_id','attempt_id']
 if(projections.some(x=>!x.startsWith('count')&&!plain.includes(name(x))))return null
 let mode: "rows" | "attempts" | null=null
 const suffix=tail.trim()
 const split=suffix.match(/^(?:(group\s+by\s+.+?)(?=\s+order\s+by|$))?(?:\s*(order\s+by\s+.+))?$/)
 if(!split)return null
 const grouping=split[1]?.replace(/^group\s+by\s+/,'').split(',').map(s=>s.trim())
 const ordering=split[2]?.replace(/^order\s+by\s+/,'').split(',').map(s=>s.trim())
 if(ordering?.some(x=>!/^(?:[a-z_]\w*\.)?[a-z_]\w*(?:\s+(?:asc|desc))?$/.test(x)))return null
 if(count.length){
   const m=count[0].match(/^count\s*\(\s*(\*|(?:[a-z_]\w*\.)?attempt_id)\s*\)(?:\s+(?:as\s+)?[a-z_]\w*)?$/)
   if(!m||!['*','attempt_id',b+'.attempt_id'].includes(m[1])||!grouping?.length||!grouping.some(x=>x===a+'.order_id'||x==='order_id')||grouping.some(x=>!orderCols.includes(x))||projections.some(x=>!x.startsWith('count')&&!orderCols.includes(name(x))))return null
   mode=m[1]==='*'?'rows':'attempts'
 }else if(grouping)return null
 return {join:kind.startsWith('left')?'LEFT':'INNER',mode}
}
