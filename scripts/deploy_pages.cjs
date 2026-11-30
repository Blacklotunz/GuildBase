// Same Pages/OIDC API used by deploy-pages, with REST artifact discovery.
// The action's internal ArtifactService lookup twice returned an empty list
// immediately after a successful upload that the REST API could already read.
module.exports=async function deployPages({github,context,core,pause=ms=>new Promise(resolve=>setTimeout(resolve,ms))}){
 try{
  let artifact;
  for(let attempt=0;attempt<6;attempt++){
   const data=await github.paginate(github.rest.actions.listWorkflowRunArtifacts,{...context.repo,run_id:context.runId,per_page:100});
   const matching=data.filter(a=>a.name==='github-pages'&&!a.expired);
   if(matching.length>1)throw Error('Più artifact Pages per questa esecuzione.');
   if(matching.length===1){artifact=matching[0];break;}await pause(2000);
  }
  if(!artifact)throw Error('Artifact Pages non disponibile per questa esecuzione.');
  const oidc=await core.getIDToken();core.setSecret(oidc);
  const {data:deployment}=await github.request('POST /repos/{owner}/{repo}/pages/deployments',{...context.repo,artifact_id:artifact.id,pages_build_version:context.sha,oidc_token:oidc});
  const id=deployment.id||deployment.status_url?.split('/').pop();if(!id)throw Error('Identificatore deployment Pages mancante.');
  for(let attempt=0;attempt<60;attempt++){
   const {data}=await github.request('GET /repos/{owner}/{repo}/pages/deployments/{deployment_id}',{...context.repo,deployment_id:id});
   if(data.status==='succeed'){const url=deployment.page_url||(await github.rest.repos.getPages(context.repo)).data.html_url;core.setOutput('page_url',url);core.info('Pubblicazione Pages riuscita.');return;}
   if(['deployment_failed','deployment_perms_error','deployment_content_failed','deployment_cancelled','deployment_lost'].includes(data.status))throw Error('Pubblicazione Pages non riuscita: '+data.status);
   await pause(5000);
  }
  throw Error('Tempo massimo della pubblicazione Pages superato.');
 }catch(error){
  // Do not serialize GitHub request objects: they can include the OIDC token.
  core.setFailed(error.status?`API Pages non riuscita (HTTP ${error.status}).`:error.message);
 }
};
