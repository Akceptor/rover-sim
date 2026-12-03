export function hasOsmFeatures(overlay){
 return !!overlay&&(overlay.water?.features?.length>0||overlay.waterFeatureCount>0||overlay.streets?.lamps?.length>0||overlay.streets?.crossings?.length>0||['benches','stairs','bridges'].some(key=>overlay.furniture?.[key]?.length>0)||['buildings','roads','plazas','landcover','trees','barriers','barrierFeatures','water'].some(key=>overlay[key]?.length>0));
}
