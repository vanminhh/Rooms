import ddExterior from '../../assets/building-models/dong-da-exterior.glb.gz?url'
import ddGround from '../../assets/building-models/dong-da-ground.glb.gz?url'
import ddTypical from '../../assets/building-models/dong-da-typical.glb.gz?url'
import hmExterior from '../../assets/building-models/hoang-mai-exterior.glb.gz?url'
import hmGround from '../../assets/building-models/hoang-mai-ground.glb.gz?url'
import hmTypical from '../../assets/building-models/hoang-mai-typical.glb.gz?url'
import cgExterior from '../../assets/building-models/cau-giay-exterior.glb.gz?url'
import cgGround from '../../assets/building-models/cau-giay-ground.glb.gz?url'
import cgTypical from '../../assets/building-models/cau-giay-typical.glb.gz?url'
import txModel from '../../assets/building-models/thanh-xuan.glb.gz?url'
import hdExterior from '../../assets/building-models/ha-dong-exterior.glb.gz?url'
import hdGround from '../../assets/building-models/ha-dong-ground.glb.gz?url'
import type { ModelBuildingId } from './model-catalog'
import type { ApprovedLayer } from './home-approved-layout'

export const approvedAssets: Record<ModelBuildingId, Partial<Record<ApprovedLayer, string>>> = {
  DD01: { exterior: ddExterior, ground: ddGround, typical: ddTypical },
  HM02: { exterior: hmExterior, ground: hmGround, typical: hmTypical },
  CG03: { exterior: cgExterior, ground: cgGround, typical: cgTypical },
  'thanh-xuan': { exterior: txModel },
  'ha-dong': { exterior: hdExterior, ground: hdGround },
}
