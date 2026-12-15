const post = async body => { const r = await fetch('http://127.0.0.1:8790/',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}); return {status:r.status,body:await r.json()} };
const key='a'.repeat(64), other='b'.repeat(64), digest='c'.repeat(64), changed='d'.repeat(64);
if (process.argv[2]==='first') {
 const results=await Promise.all(Array.from({length:10},()=>post({op:'rate',bucket:'auth',limit:3,windowMs:600000})));
 const allowed=results.filter(r=>r.body.allowed===true).length; if(allowed!==3) throw Error(`rate allowed ${allowed}`);
 const claims=await Promise.all(Array.from({length:8},()=>post({op:'claim',key,digest}))); if(claims.filter(r=>r.body.state==='claimed').length!==1) throw Error('duplicate claim');
 if((await post({op:'claim',key,digest:changed})).body.state!=='conflict') throw Error('conflict');
 if((await post({op:'claim',key:other,digest})).body.state!=='claimed') throw Error('pending');
 if((await post({op:'finish',key,digest})).body.state!=='committed') throw Error('finish');
 console.log('local DO concurrency: rate 3/10, one claim, changed payload conflict');
} else {
 const a=await post({op:'claim',key,digest}), b=await post({op:'claim',key:other,digest}), c=await post({op:'rate',bucket:'auth',limit:3,windowMs:600000});
 if(a.body.state!=='already_committed'||b.body.state!=='in_doubt'||c.body.allowed!==false) throw Error(JSON.stringify({a,b,c}));
 console.log('local DO restart: committed, in-doubt and rate state persisted');
}
