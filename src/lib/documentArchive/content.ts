export type ContractBlock = {kind:'text'|'heading'|'section';text:string} | {kind:'table';head:string[];body:string[][]} | {kind:'signatures';labels:string[]};
export function archiveContent(){
 const blocks:ContractBlock[]=[];
 function line(text:string,bold=false){blocks.push({kind:bold?'heading':'text',text});}
 function table(head:string[],body:string[][]){blocks.push({kind:'table',head,body});}
 function signatures(labels:string[]){blocks.push({kind:'signatures',labels});}
 return {blocks,line,table,signatures};
}
