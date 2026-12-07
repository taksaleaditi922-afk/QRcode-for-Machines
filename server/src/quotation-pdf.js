import PDFDocument from 'pdfkit';
import { fileURLToPath } from 'node:url';
import { calculate } from './sales-domain.js';
import template from '../../shared/quotation-template.json' with {type:'json'};

const W=594.96,H=841.92,X=33,RIGHT=563.25,WIDTH=RIGHT-X,MID=298.5,BLUE='#07579e',BORDER='#808080';
const asset=name=>fileURLToPath(new URL('../assets/quotation/'+name,import.meta.url));
const cash=paise=>new Intl.NumberFormat('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2}).format(paise/100);
const wordsSmall=['Zero','One','Two','Three','Four','Five','Six','Seven','Eight','Nine','Ten','Eleven','Twelve','Thirteen','Fourteen','Fifteen','Sixteen','Seventeen','Eighteen','Nineteen'];
function integerWords(n){
  if(n<20)return wordsSmall[n];
  if(n<100)return ['','','Twenty','Thirty','Forty','Fifty','Sixty','Seventy','Eighty','Ninety'][Math.floor(n/10)]+(n%10?' '+integerWords(n%10):'');
  for(const [value,label] of [[10000000,'Crore'],[100000,'Lakh'],[1000,'Thousand'],[100,'Hundred']])if(n>=value)return integerWords(Math.floor(n/value))+' '+label+(n%value?(value===100?' and ':' ')+integerWords(n%value):'');
}
export function amountInWords(paise){if(!Number.isSafeInteger(paise)||paise<0)throw new Error('Invalid quotation amount.');return integerWords(Math.floor(paise/100))+(paise%100?' and '+integerWords(paise%100)+' Paise':'')+' only';}
const states={'01':'Jammu and Kashmir','02':'Himachal Pradesh','03':'Punjab','04':'Chandigarh','05':'Uttarakhand','06':'Haryana','07':'Delhi','08':'Rajasthan','09':'Uttar Pradesh','10':'Bihar','11':'Sikkim','12':'Arunachal Pradesh','13':'Nagaland','14':'Manipur','15':'Mizoram','16':'Tripura','17':'Meghalaya','18':'Assam','19':'West Bengal','20':'Jharkhand','21':'Odisha','22':'Chhattisgarh','23':'Madhya Pradesh','24':'Gujarat','25':'Daman and Diu','26':'Dadra and Nagar Haveli and Daman and Diu','27':'Maharashtra','29':'Karnataka','30':'Goa','31':'Lakshadweep','32':'Kerala','33':'Tamil Nadu','34':'Puducherry','35':'Andaman and Nicobar Islands','36':'Telangana','37':'Andhra Pradesh','38':'Ladakh'};
export function placeOfSupply(customer={},explicit=''){
  const raw=String(explicit||customer.state||'').trim();
  const prefix=raw.match(/^([0-9]{2})\s*[- ]/)?.[1]||Object.keys(states).find(code=>states[code].toLowerCase()===raw.toLowerCase())||(!explicit?String(customer.gstin||'').match(/^\d{2}/)?.[0]:null);
  return {code:prefix||'',label:prefix?`${prefix}-${states[prefix]||raw.replace(/^\d{2}\s*[- ]/,'')}`:raw};
}
export function quotationTaxRows(items,customer={},supply=''){
  const state=placeOfSupply(customer,supply),groups=new Map();
  for(const item of items){const base=item.subtotal-item.discountAmount;const old=groups.get(item.tax)||{base:0,tax:0};old.base+=base;old.tax+=item.taxAmount;groups.set(item.tax,old);}
  return [...groups].sort((a,b)=>a[0]-b[0]).flatMap(([rate,group])=>{
    if(state.code===template.sellerStateCode){const first=Math.floor(group.tax/2);return [{type:'CGST',base:group.base,rate:rate/2,tax:first},{type:'SGST',base:group.base,rate:rate/2,tax:group.tax-first}];}
    return [{type:state.code?'IGST':'GST',base:group.base,rate,tax:group.tax}];
  });
}
export async function createQuotationPdf(quote){
  const sums=calculate(quote.items),customer=quote.customerSnapshot||{},taxes=quotationTaxRows(sums.items,customer,quote.placeOfSupply);
  const doc=new PDFDocument({size:[W,H],margin:0,autoFirstPage:true,bufferPages:true,info:{Title:'Estimate '+(quote.number||'DRAFT'),Author:template.companyName,Subject:'Customer estimate'}});
  const chunks=[];const result=new Promise((resolve,reject)=>{doc.on('data',chunk=>chunks.push(chunk));doc.on('end',()=>resolve(Buffer.concat(chunks)));doc.on('error',reject);});
  function rect(x,y,w,h,color){if(color)doc.save().fillColor(color).rect(x,y,w,h).fill().restore();doc.save().lineWidth(.45).strokeColor(BORDER).rect(x,y,w,h).stroke().restore();}
  function text(value,x,y,w,{size=9.2,bold=false,align='left',color='#000000'}={}){doc.font(bold?'Helvetica-Bold':'Helvetica').fontSize(size).fillColor(color).text(String(value??''),x,y,{width:w,align,lineGap:0,paragraphGap:0});}
  function textHeight(value,width,size=9.2,bold=false){return doc.font(bold?'Helvetica-Bold':'Helvetica').fontSize(size).heightOfString(String(value??''),{width,lineGap:0});}
  function header(){
    doc.image(asset('letterhead.png'),X,35,{width:WIDTH,height:100.75});
    doc.save().fillColor('#ffffff').rect(X+2,77,151,39).fill().restore();
    doc.image(fileURLToPath(new URL('../../client/public/ve-r-mobility.jpg',import.meta.url)),X+5,79,{fit:[143,35],align:'left',valign:'center'});
  }
  function newPage(){doc.addPage();header();text('Estimate No.: '+(quote.number||'DRAFT')+' | '+(customer.name||''),X,138,WIDTH,{size:8,align:'right'});return 154;}
  function customerBlock(){
    const name=customer.name||'',address=String(customer.address||'').trim(),supply=placeOfSupply(customer,quote.placeOfSupply);
    const date=new Date(quote.createdAt||Date.now()).toLocaleDateString('en-GB',{day:'2-digit',month:'2-digit',year:'numeric',timeZone:'Asia/Kolkata'}).replaceAll('/','-');
    const nameHeight=textHeight(name,257,9.2,true),addressHeight=textHeight(address,257);
    const bodyHeight=Math.max(96,nameHeight+addressHeight+52),top=135.75;
    rect(X,top,MID-X,16.5,BLUE);rect(MID,top,RIGHT-MID,16.5,BLUE);
    text('Estimate For',36,top+2.5,255,{bold:true,color:'#ffffff'});text('Estimate Details',MID+3,top+2.5,RIGHT-MID-6,{bold:true,color:'#ffffff',align:'right'});
    rect(X,top+16.5,MID-X,bodyHeight);rect(MID,top+16.5,RIGHT-MID,bodyHeight);
    let y=top+18.5;text(name,36,y,257,{bold:true});y+=nameHeight+4;text(address,36,y,257);y+=addressHeight+6;
    text('Contact No.: '+(customer.mobile||''),36,y,257);y+=15;text('GSTIN Number: '+(customer.gstin||''),36,y,257);y+=15;text('State: '+placeOfSupply(customer).label,36,y,257);
    text('Estimate No.: '+(quote.number||'DRAFT'),MID+4,top+21,RIGHT-MID-8,{align:'right'});text('Date: '+date,MID+4,top+34,RIGHT-MID-8,{align:'right'});text('Place of Supply: '+supply.label,MID+4,top+47,RIGHT-MID-8,{align:'right'});
    return top+16.5+bodyHeight;
  }
  const columns=[15.75,98.25,40.5,40.5,44.25,40.5,44.25,71.25,45,44.25,45.75];
  const labels=['#','Item name','Item\nCode','HSN/\nSAC','Quantity','Unit','Price/\nUnit','Taxable\namount','GST','Final\nRate','Amount'];
  function cellSize(value,column,size,bold){
    if(column<4&&column!==0)return size;
    doc.font(bold?'Helvetica-Bold':'Helvetica');
    while(size>5&&String(value).split('\n').some(line=>doc.fontSize(size).widthOfString(line)>columns[column]-4))size-=.15;
    return size;
  }
  function cellHeight(value,column,size,nameStyle=false){
    if(column!==1||!nameStyle)return textHeight(value,columns[column]-4,size);
    const [name,...rest]=String(value).split('\n');
    return textHeight(name,columns[column]-4,size,true)+(rest.length?textHeight(rest.join('\n'),columns[column]-4,size):0);
  }
  function gridRow(values,y,height,{heading=false,bold=false,sizes=[]}={}){
    let x=X;
    values.forEach((value,i)=>{
      const width=columns[i];rect(x,y,width,height,heading?BLUE:null);
      const size=heading?sizes[i]||8.8:cellSize(value,i,sizes[i]||8.8,bold);
      const nameStyle=i===1&&!heading&&!bold,th=cellHeight(value,i,size,nameStyle),top=y+Math.max(3,(height-th)/2);
      if(nameStyle){const [name,...rest]=String(value).split('\n');text(name,x+2,top,width-4,{size,bold:true});if(rest.length)text(rest.join('\n'),x+2,top+textHeight(name,width-4,size,true),width-4,{size});}
      else text(value,x+2,top,width-4,{size,bold:bold||heading,align:i<4?'left':'right',color:heading?'#ffffff':'#000000'});
      x+=width;
    });
    return y+height;
  }
  header();let y=customerBlock();y=gridRow(labels,y,27,{heading:true});
  for(const [index,item] of sums.items.entries()){
    const name=[item.name,...(item.model&& !String(item.name).includes(item.model)?[item.model]:[])].filter(Boolean).join('\n');
    const values=[index+1,name,item.itemCode||'',item.hsn||'',item.quantity,item.unit||'NOS',cash(Math.round(item.unitPrice*100)),cash(item.subtotal-item.discountAmount),cash(item.taxAmount)+`\n(${Number(item.tax).toFixed(1)}%)`,cash(Math.round(item.total/item.quantity)),cash(item.total)];
    const rowHeight=Math.max(27.75,...values.map((value,i)=>cellHeight(value,i,cellSize(value,i,i===1?9.1:8.8,false),i===1)+7));
    if(rowHeight>560)throw Object.assign(new Error('Shorten the product name or model before generating this estimate.'),{status:422});
    if(y+rowHeight>770){y=newPage();y=gridRow(labels,y,27,{heading:true});}
    y=gridRow(values,y,rowHeight,{sizes:values.map((_,i)=>i===1?9.1:8.8)});
  }
  if(y+16.5>780){y=newPage();y=gridRow(labels,y,27,{heading:true});}
  y=gridRow(['','Total','','',sums.items.reduce((sum,item)=>sum+item.quantity,0),'','',cash(sums.subtotal-sums.discount),cash(sums.tax),'',cash(sums.total)],y,16.5,{bold:true});
  // Repeat the compact tax header when many tax rates need their own summary page.
  const taxColumns=[67.5,75,52.5,70.5],taxWidth=MID-X;
  const taxHeading=()=>{let x=X;['Tax type','Taxable amount','Rate','Tax amount'].forEach((value,index)=>{rect(x,y,taxColumns[index],15.75,BLUE);text(value,x+2,y+3,taxColumns[index]-4,{size:8.3,bold:true,color:'#ffffff',align:index?'right':'left'});x+=taxColumns[index];});rect(MID,y,RIGHT-MID,15.75,BLUE);text('Amounts',MID+2,y+3,RIGHT-MID-4,{bold:true,color:'#ffffff'});y+=15.75;};
  if(y+90>780)y=newPage();
  let summaryTop=y;taxHeading();let index=0;
  for(const tax of taxes){
    if(y+16>775){rect(X,summaryTop,taxWidth,y-summaryTop);rect(MID,summaryTop,RIGHT-MID,y-summaryTop);y=newPage();summaryTop=y;taxHeading();}
    let x=X;[tax.type,cash(tax.base),tax.rate.toFixed(1)+'%',cash(tax.tax)].forEach((value,column)=>{text(value,x+2,y+3,taxColumns[column]-4,{size:8.8,align:column?'right':'left'});x+=taxColumns[column];});
    if(index===0){text('Subtotal',MID+2,y+3,120);text(cash(sums.total),MID+125,y+3,RIGHT-MID-127,{align:'right'});}if(index===1){text('Total',MID+2,y+3,120,{bold:true});text(cash(sums.total),MID+125,y+3,RIGHT-MID-127,{align:'right',bold:true});}
    y+=15.75;index++;
  }
  if(taxes.length<2){text('Total',MID+2,y+3,120,{bold:true});text(cash(sums.total),MID+125,y+3,RIGHT-MID-127,{align:'right',bold:true});y+=15.75;}
  rect(X,summaryTop,taxWidth,y-summaryTop);rect(MID,summaryTop,RIGHT-MID,y-summaryTop);
  const words=amountInWords(sums.total),wordsHeight=Math.max(15.75,textHeight(words,taxWidth-6,9.1)+4);
  if(y+15.75+wordsHeight>780)y=newPage();
  rect(X,y,taxWidth,15.75,BLUE);text('Estimate Amount in Words',X+3,y+3,taxWidth-6,{bold:true,color:'#ffffff',align:'center'});rect(MID,y,RIGHT-MID,15.75+wordsHeight);y+=15.75;rect(X,y,taxWidth,wordsHeight);text(words,X+3,y+3,taxWidth-6,{align:'center',size:9.1});y+=wordsHeight;
  const terms=String(quote.terms||template.terms),custom=terms!==template.terms;
  const blocks=[];
  if(!custom)blocks.push(terms);
  else{
    // Keep custom terms complete, splitting at rendered line boundaries rather than clipping them.
    const lines=[];doc.font('Helvetica').fontSize(9.1);
    for(const paragraph of terms.split('\n')){
      let line='';
      for(const word of paragraph.split(/\s+/)){
        if(doc.widthOfString(word)>166){
          if(line){lines.push(line);line='';}
          for(const char of word){if(doc.widthOfString(line+char)>166){lines.push(line);line='';}line+=char;}
        }else if(doc.widthOfString(line+(line?' ':'')+word)>166){lines.push(line);line=word;}
        else line+=(line?' ':'')+word;
      }
      lines.push(line);
    }
    let block='';
    for(const line of lines){const next=block?(block+'\n'+line):line;if(textHeight(next,166,9.1)>580&&block){blocks.push(block);block=line;}else block=next;}
    if(block)blocks.push(block);
  }
  for(const [index,block] of blocks.entries()){
    const footerHeight=custom?Math.max(352.5,textHeight(block,166,9.1)+25):352.5;
    if(index>0||y+footerHeight>H-35)y=newPage();
    doc.image(asset('bank-terms-signatory.png'),X,y,{width:WIDTH,height:352.5});
    if(custom){doc.save().fillColor('#ffffff').rect(210.5,y+16,175.5,footerHeight-16).fill().restore();text(block,215.5,y+20,166,{size:9.1});}
    rect(X,y,177,15.75,BLUE);text('Bank Details',X+3,y+3,170,{size:8.8,bold:true,color:'#ffffff'});
    rect(210,y,177,15.75,BLUE);text(index>0?'Terms and Conditions (Continued)':'Terms and Conditions',213,y+3,170,{size:8.8,bold:true,color:'#ffffff'});
    if(footerHeight>352.5){doc.save().fillColor('#ffffff').rect(X,y+352.5,176.25,footerHeight-352.5).fill().rect(387,y+352.5,176.25,footerHeight-352.5).fill().restore();for(const x of [X,210,387,RIGHT])doc.strokeColor(BORDER).lineWidth(.45).moveTo(x,y+352.5).lineTo(x,y+footerHeight).stroke();doc.moveTo(X,y+footerHeight).lineTo(RIGHT,y+footerHeight).stroke();}
  }
  doc.end();return result;
}
