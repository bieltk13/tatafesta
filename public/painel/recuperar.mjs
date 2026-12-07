import {validPublicConfig, validatePassword} from './recovery-model.mjs';
const $=id=>document.getElementById(id), message=s=>{$('status').textContent=s};
let client,recovery=false;
async function init(){try{
 const cfg=window.TATA_CONFIG;if(!validPublicConfig(cfg))throw Error('Conexão não configurada.');
 const {createClient}=await import('./vendor/supabase.mjs');
 // Recovery uses a separate session namespace so an ordinary admin login cannot unlock this form.
 client=createClient(cfg.url,cfg.key,{auth:{storageKey:'tata-recovery',persistSession:false,autoRefreshToken:false,detectSessionInUrl:true,flowType:'implicit'}});
 client.auth.onAuthStateChange((event,session)=>{if(event==='PASSWORD_RECOVERY'&&session){recovery=true;$('request').hidden=true;$('change').hidden=false;message('Escolha uma nova senha para sua conta.');history.replaceState(null,'',location.pathname);}});
 const {error}=await client.auth.getSession();if(error)throw Error(error.message);
 if(!recovery){$('request').hidden=false;message('Informe seu e-mail para receber um link. Se o link expirou, solicite outro.');}
}catch(e){message('Não foi possível iniciar a recuperação. Verifique a conexão e solicite um novo link.');}}
$('request').addEventListener('submit',async e=>{e.preventDefault();const b=e.target.querySelector('button');b.disabled=true;try{const {error}=await client.auth.resetPasswordForEmail($('email').value.trim(),{redirectTo:new URL('recuperar.html',location.href).href});if(error)throw error;message('Se a conta estiver cadastrada, você receberá um link. Confira também o spam.');}catch{message('Não foi possível solicitar o link agora. Tente mais tarde ou fale com o administrador.');}finally{b.disabled=false;}});
$('change').addEventListener('submit',async e=>{e.preventDefault();if(!recovery)return;const b=e.target.querySelector('button');b.disabled=true;try{const password=validatePassword($('password').value,$('repeat').value);const {error}=await client.auth.updateUser({password});if(error)throw Error('Não foi possível alterar a senha. Solicite um novo link.');recovery=false;$('change').reset();$('change').hidden=true;const {error:signoutError}=await client.auth.signOut({scope:'global'});message(signoutError?'Senha alterada. O encerramento global de sessões não foi confirmado.':'Senha alterada. Volte ao login e entre com a nova senha.');}catch(e){message(e.message)}finally{b.disabled=false;}});
init();
