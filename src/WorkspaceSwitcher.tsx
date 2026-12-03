import { translate } from './translate'
import { type Language } from './language'
import { useWorkspace } from './WorkspaceContext'
import { workspaceDisplayName } from './workspaceModel'
import './workspace-switcher.css'

const circles=[{x:15,y:5},{x:5,y:11},{x:5,y:23},{x:15,y:29},{x:25,y:23},{x:25,y:11}]

export default function WorkspaceSwitcher({language,onActivate}:{language:Language;onActivate:()=>void}){
  const workspace=useWorkspace()
  const number=(id:string)=>workspace.items.findIndex(item=>item.id===id)+1
  return <div className="map-workspaces" role="group" aria-label={translate(language, "Переключить рабочее пространство", "Switch workspace")}>
    {circles.map((circle,index)=>{
      const item=workspace.items[index],active=item?.id===workspace.current.id
      const label=item?`${number(item.id)} · ${workspaceDisplayName(item.id,item.name,language)}`:translate(language, "Свободное место для пространства", "Available workspace slot")
      return <button key={index} type="button" className={`map-workspace-dot${active?' is-active':''}${!item?' is-empty':''}`}
        style={{left:`${circle.x/30*100}%`,top:`${circle.y/34*100}%`}}
        data-workspace-id={item?.id} aria-label={label} title={label} disabled={!item}
        onClick={()=>{if(item){onActivate();workspace.activate(item.id)}}}>{item?number(item.id):null}</button>
    })}

  </div>
}
