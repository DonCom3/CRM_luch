'use strict';
/* Standalone task and direct chats: access isolation, task linkage, receipts and file delivery. */
const {spawn}=require('node:child_process');
const fs=require('node:fs');const os=require('node:os');const path=require('node:path');const crypto=require('node:crypto');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'crm-threads-test-')),PORT=3122;
const pw=()=> 'Tmp-'+crypto.randomBytes(9).toString('hex');
const env={...process.env,PORT:String(PORT),DATA_DIR:tmp,COOKIE_SECURE:'0',
 INITIAL_PASSWORD_KVV123:pw(),INITIAL_PASSWORD_VILKOV123:pw(),INITIAL_PASSWORD_LYUTYY123:pw()};
const base='http://127.0.0.1:'+PORT,jars={};
async function req(who,p,opts={}){const r=await fetch(base+p,{method:opts.method||'GET',headers:{'Content-Type':'application/json','X-Requested-With':'fetch',Cookie:jars[who]||''},body:opts.body?JSON.stringify(opts.body):undefined});const set=r.headers.get('set-cookie');if(set)jars[who]=set.split(';')[0];return{status:r.status,data:await r.json().catch(()=>({}))};}
function assert(ok,msg){if(!ok)throw new Error('FAIL: '+msg);console.log('ok -',msg);}
async function login(who,name,initial){let r=await req(who,'/api/login',{method:'POST',body:{login:name,password:initial}});assert(r.status===200,'вход '+name);r=await req(who,'/api/change-password',{method:'POST',body:{current:initial,next:'New-'+crypto.randomBytes(9).toString('hex')}});assert(r.status===200,'смена пароля '+name);}
(async()=>{const srv=spawn('node',['server.js'],{cwd:path.join(__dirname,'..'),env,stdio:'pipe'});try{
 for(let i=0;i<60;i++){try{if((await fetch(base+'/api/health')).ok)break;}catch{}await new Promise(r=>setTimeout(r,200));}
 await login('admin','KVV123',env.INITIAL_PASSWORD_KVV123);
 await login('mgr','Vilkov123',env.INITIAL_PASSWORD_VILKOV123);
 await login('other','Lyutyy123',env.INITIAL_PASSWORD_LYUTYY123);

 let r=await req('admin','/api/chats',{method:'POST',body:{kind:'task',title:'Подготовить КП по новому объекту',due_date:'2026-12-29',participants:['Vilkov123']}});
 assert(r.status===201&&r.data.id&&r.data.task_id,'создан чат по задаче вместе с реальной задачей');
 const threadId=r.data.id,taskId=r.data.task_id;
 r=await req('mgr','/api/state');assert(r.data.tasks.some(t=>t.id===taskId),'участник чата видит задачу в разделе «Задачи»');
 r=await req('other','/api/state');assert(!r.data.tasks.some(t=>t.id===taskId),'посторонний сотрудник не видит чужую задачу');
 r=await req('mgr','/api/chats');assert(r.data.chats.some(c=>c.thread_id===threadId&&c.thread_kind==='task'),'чат задачи отображается у участника');
 r=await req('other','/api/chat-threads/'+threadId+'/messages');assert(r.status===403,'постороннему закрыт доступ к чату задачи');
 r=await req('mgr','/api/chat-threads/'+threadId+'/messages',{method:'POST',body:{text:'Начал подготовку КП'}});
 assert(r.status===201,'участник отправляет сообщение в чате задачи');
 r=await req('admin','/api/chat-threads/'+threadId+'/messages?after=0');
 assert(r.status===200&&r.data.messages.length===1&&r.data.messages[0].text==='Начал подготовку КП','сообщение доступно второму участнику');
 r=await req('mgr','/api/chat-threads/'+threadId+'/messages?after=0');
 assert(r.data.receipt_updates[0].delivered_count===1,'отправитель видит отметку доставки');
 r=await req('admin','/api/chat-threads/'+threadId+'/read',{method:'POST',body:{last_read_message_id:r.data.messages[0].id}});
 assert(r.status===200,'прочтение фиксируется');
 r=await req('mgr','/api/chat-threads/'+threadId+'/messages?after=0');
 assert(r.data.receipt_updates[0].read_count===1,'отправитель видит отметку прочтения');

 const fileData=Buffer.from('thread-file-test').toString('base64');
 r=await req('admin','/api/chat-threads/'+threadId+'/messages',{method:'POST',body:{text:'Файл',file:{filename:'brief.txt',mime:'text/plain',data_base64:fileData}}});
 assert(r.status===201&&r.data.file_id,'в чат задачи прикрепляется файл');
 r=await req('mgr','/api/thread-files/'+r.data.file_id);
 assert(r.status===200,'файл доступен участнику чата');

 r=await req('admin','/api/chats',{method:'POST',body:{kind:'direct',participants:['Vilkov123']}});
 assert(r.status===201&&r.data.id,'создан личный диалог без объекта и задачи');
 const directId=r.data.id;
 r=await req('admin','/api/chats',{method:'POST',body:{kind:'direct',participants:['Vilkov123']}});
 assert(r.status===200&&r.data.id===directId&&r.data.existing,'повторное создание открывает существующий личный диалог');
 r=await req('other','/api/chat-threads/'+directId+'/messages');assert(r.status===403,'личный диалог недоступен третьему сотруднику');
 r=await req('mgr','/api/chat-threads/'+directId+'/messages',{method:'POST',body:{text:'Привет'}});
 assert(r.status===201,'участник может ответить в личном диалоге');
 r=await req('mgr','/api/state');assert(!r.data.tasks.some(t=>t.title==='Привет'),'личный диалог не создаёт фиктивную задачу');
 r=await req('admin','/api/chats');assert(r.data.chats.some(c=>c.thread_id===directId&&c.thread_kind==='direct'),'личный диалог виден в общем списке чатов');

 r=await req('other','/api/tasks/'+taskId,{method:'DELETE'});assert(r.status===403,'участник чата не может удалить задачу');
 r=await req('mgr','/api/tasks/'+taskId,{method:'PUT',body:{done:true}});assert(r.status===200,'участник может отметить выполнение задачи');
 console.log('STANDALONE CHATS TEST PASSED');
}finally{srv.kill();fs.rmSync(tmp,{recursive:true,force:true});}})().catch(e=>{console.error(e.message);process.exit(1);});
