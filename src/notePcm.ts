export const sampleRms=(samples:Float32Array)=>Math.sqrt(samples.reduce((sum,value)=>sum+value*value,0)/Math.max(1,samples.length))
