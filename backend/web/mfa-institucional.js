// Obrigatoriedade em PROD, independente da política de permissões dos módulos.
import {podeAdministrar} from "../dominio/permissoes.js";
import {perfilEditorial} from "../dominio/governanca.js";

export async function exigeMfaInstitucional(banco,config,usuario){
 if(config.ambiente!=="prod"||!usuario?.is_active)return false;
 const c=await banco.um("SELECT CASE WHEN mfa_secret IS NOT NULL AND mfa_secret <> '' THEN 1 ELSE 0 END AS ativo FROM auth_user WHERE id=?",[usuario.id]);
 if(!c)return true;
 if(Number(c.ativo)===1)return false;
 if(podeAdministrar(usuario))return true;
 const p=await banco.um("SELECT papel,setor FROM core_corp_perfil WHERE usuario_id=?",[usuario.id]);
 if(["diretoria","desenvolvimento","gestor","administracao"].includes(p?.papel))return true;
 const editorial=await perfilEditorial(banco,p,usuario.id);
 if(editorial?.liderWiki||editorial?.editorWiki)return true;
 if(await banco.um("SELECT usuario_id FROM core_ti_acesso WHERE usuario_id=? LIMIT 1",[usuario.id]))return true;
 return Boolean(await banco.um("SELECT usuario_id FROM core_org_editor WHERE usuario_id=?",[usuario.id]));
}
