// Material animation and ageing are implemented by gpu/details.js.
// Keep an inventory for the diagnostics once the street has been batched.
export function finishStreet(model) {
  const materials = new Set();
  model.traverse(node=>{
    if (node.isMesh && node.material?.isMeshStandardMaterial &&
        (node.material.userData.shopClock || /^B01\.(Foliage|Canvas|Plank|BridgeOak|Flashing|Iron|WheelDust|Footstone[BC]?|CurbStain)$/.test(node.material.name))) materials.add(node.material.name);
  });
  return { materials:[...materials] };
}
