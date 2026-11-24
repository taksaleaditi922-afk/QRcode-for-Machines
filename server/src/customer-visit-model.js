import mongoose from 'mongoose';
const {Schema,model}=mongoose;
const point=new Schema({latitude:Number,longitude:Number,accuracy:Number},{_id:false});
const photo=new Schema({filename:String,url:String},{_id:false});
const schema=new Schema({employee:{type:Schema.Types.ObjectId,required:true},employeeRole:{type:String,enum:['engineer','sales'],required:true},employeeName:String,customer:{type:Schema.Types.ObjectId,required:true},customerType:{type:String,enum:['crm','registered'],required:true},customerName:String,customerLocation:point,punchInAt:{type:Date,required:true},punchInLocation:{type:point,required:true},punchInPhoto:{type:photo,required:true},punchOutAt:Date,punchOutLocation:point,punchOutPhoto:photo,active:{type:Boolean,default:true},requestId:{type:String,required:true},completionRequestId:String,locationRestriction:Schema.Types.Mixed},{timestamps:true});
schema.index({employee:1,employeeRole:1},{unique:true,partialFilterExpression:{active:true}});
schema.index({employee:1,employeeRole:1,requestId:1},{unique:true});
schema.index({punchInAt:-1});
export const CustomerVisit=model('CustomerVisit',schema);
