const uuid = n => `b1111111-1111-4111-8111-${String(n).padStart(12,'0')}`;
const today = new Date().toISOString().slice(0,10), month=today.slice(0,7), stamp=today+'T08:00:00Z';
const names=['أحمد محمد عبدالرحمن حسن – اسم طويل لاختبار عرض البيانات','Khaled Hassan Rider – long name for responsive testing','محمد علي'];
const apps=[{id:uuid(101),name:'تطبيق التوصيل الرئيسي',name_en:'Delivery platform',brand_color:'#2156bd',text_color:'#ffffff',is_active:true,is_archived:false,custom_columns:[],work_type:'orders',logo_url:null,scheme_id:uuid(201)}];
const employee_apps=names.map((_,i)=>({id:uuid(301+i),employee_id:uuid(i+1),app_id:apps[0].id,status:'active',apps:apps[0]}));
const employees=names.map((name,i)=>({id:uuid(i+1),name,name_en:'Rider '+i,national_id:'200000000'+i,phone:'050000000'+i,email:'fixture'+i+'@example.invalid',status:'active',salary_type:'orders',base_salary:2000,job_title:'مندوب توصيل',city:'الرياض',cities:['الرياض'],nationality:'مصر',join_date:'2024-01-01',probation_end_date:null,sponsorship_status:'transferred',residency_expiry:'2026-10-12',health_insurance_expiry:'2026-10-15',license_expiry:'2026-10-18',license_status:'valid',iban:'SA0000000000000000000000',bank_account_number:'000000000',personal_photo_url:null,commercial_record:'مؤسسة وصلة لخدمات النقل والتوصيل',employee_apps:[employee_apps[i]],preferred_language:'ar',telegram_notifications_enabled:false}));
employee_apps.forEach((a,i)=>a.employees={...employees[i],employee_apps:[]});
const vehicles=employees.map((e,i)=>({id:uuid(401+i),plate_number:'أ ب ج '+(1234+i),plate_number_en:'ABC '+(1234+i),type:'motorcycle',brand:'هوندا',model:'Wave',year:2024,status:'active',has_fuel_chip:true,insurance_expiry:'2026-10-10',registration_expiry:'2026-10-13',authorization_expiry:'2026-10-18',assigned_employee_id:e.id,notes:'بيانات اصطناعية للفحص فقط'}));
const schemes=[{id:uuid(201),name:'مخطط الراتب الأساسي للتوصيل',name_en:'Delivery scheme',scheme_type:'order_based',status:'active',monthly_amount:null,target_orders:400,target_bonus:500,created_at:stamp}];
const tiers=[{id:uuid(202),scheme_id:uuid(201),from_orders:0,to_orders:null,price_per_order:5,tier_order:1,tier_type:'fixed',incremental_threshold:null,incremental_price:null}];schemes[0].salary_scheme_tiers=tiers;apps[0].salary_schemes=schemes[0];
const parts=[{id:uuid(501),name_ar:'فلتر زيت أصلي مع عبوة زيت المحرك وقطع الصيانة الدورية – اختبار اسم طويل',stock_quantity:12,min_stock_alert:3,unit:'قطعة',unit_cost:45,part_number:'FILTER-01',supplier:'مورد قطع الغيار',notes:'اختبار',invoice_number:'INV-0001',invoice_date:today,invoice_id:uuid(502),created_at:stamp}];
const logs=vehicles.map((v,i)=>({id:uuid(601+i),vehicle_id:v.id,employee_id:employees[i].id,maintenance_date:today,type:'غيار زيت',odometer_reading:15000,total_cost:90,status:'مكتملة',notes:'تم تغيير الزيت والفلتر وفحص الفرامل والإطارات مع وصف طويل لاختبار عرض تفاصيل الصيانة.',vehicles:v,employees:employees[i],maintenance_parts:[{id:uuid(611+i),part_id:parts[0].id,quantity_used:2,cost_at_time:45,spare_parts:parts[0]}]}));
const orders=employees.flatMap((e,i)=>[1,2,3].map(day=>({id:uuid(700+i*10+day),employee_id:e.id,app_id:apps[0].id,date:month+'-0'+day,orders_count:10+day+i,apps:apps[0],employees:e})));
const attendance=employees.map((e,i)=>({id:uuid(801+i),employee_id:e.id,date:today,status:i===2?'absent':'present',note:null,check_in:'08:00',check_out:'17:00'}));
const balances=employees.map(e=>({employee_id:e.id,employee_name:e.name,opening_days:10,accrued_days:5,carryover_days:0,adjustment_days:0,used_days:2,encashed_days:0,settled_days:13,pending_days:2,available_days:11}));
export const tables={employees,apps,employee_apps,vehicles,daily_orders:orders,attendance,salary_schemes:schemes,salary_scheme_tiers:tiers,spare_parts:parts,maintenance_logs:logs,
  commercial_records:[{id:uuid(901),name:employees[0].commercial_record,registration_number:'1010000000',residency_renewal_monthly_cost:2400,residency_renewal_cost_period:'monthly'}],
  app_monthly_activations:[{app_id:apps[0].id,month_year:month,is_active:true}],app_targets:[{id:uuid(902),app_id:apps[0].id,month_year:month,target_orders:400,target_bonus:500,apps:apps[0]}],
  vehicle_assignments:vehicles.map((v,i)=>({id:uuid(1001+i),vehicle_id:v.id,employee_id:employees[i].id,start_date:'2026-01-01',end_date:null,returned_at:null,start_at:'2026-01-01T08:00:00Z',vehicles:v,employees:employees[i],created_at:stamp})),
  vehicle_mileage_daily:employees.map((e,i)=>({id:uuid(1101+i),employee_id:e.id,date:today,fuel_cost:25+i,km_total:150+i,employees:e})),
  daily_shifts:employees.map((e,i)=>({id:uuid(1201+i),employee_id:e.id,app_id:apps[0].id,date:today,hours:8,shift_hours:8,shift_count:1,amount:80,notes:'اختبار وردية',apps:apps[0],employees:e})),
  leave_balances:balances,leave_policies:[{id:uuid(1301),name:'السياسة الافتراضية',days_before_threshold:21,days_after_threshold:30,seniority_threshold_years:5,max_carryover_days:15,carryover_expiry_months:6,count_weekly_rest:true,extend_on_holiday:true,is_active:true}],
  leave_types:[{id:uuid(1302),code:'annual',name_ar:'سنوية',name_en:'Annual',is_paid:true,affects_balance:true,requires_attachment:false,max_days_per_year:null,is_active:true,sort_order:1}],
  leave_requests:[{id:uuid(1303),employee_id:employees[0].id,leave_type_id:uuid(1302),start_date:'2026-10-10',end_date:'2026-10-12',calendar_days:3,holiday_extension_days:0,deducted_days:3,status:'pending',reason:'إجازة شخصية مع سبب طويل للاختبار',employees:employees[0],leave_types:{name_ar:'سنوية',affects_balance:true},created_at:stamp,includes_flight_ticket:false,flight_ticket_status:'none'}],
  advances:[{id:uuid(1401),employee_id:employees[0].id,amount:500,monthly_amount:100,status:'active',description:'سلفة اختبار',notes:'بيانات اختبار فقط',created_at:stamp,start_month:month,employees:employees[0],advance_installments:[{id:uuid(1402),amount:100,month_year:month,is_paid:false}]}],
  finance_transactions:['revenue','expense'].map((type,i)=>({id:uuid(1501+i),type,category:i?'صيانة':'منصات',description:i?'صيانة دورية وقطع غيار':'إيراد تطبيق التوصيل الرئيسي',amount:i?500:4500,month_year:month,date:today,is_auto:false,reference_type:null,reference_id:null,notes:null,created_at:stamp})),
  treasury_accounts:[{id:uuid(1601),name:'الخزينة الرئيسية',type:'cash',currency:'SAR',opening_balance:10000,is_active:true}],treasury_categories:[{id:uuid(1602),name:'إيرادات التوصيل',type:'income',is_active:true}],
  treasury_transactions:[{id:uuid(1603),account_id:uuid(1601),category_id:uuid(1602),type:'income',amount:1000,transaction_date:today,description:'حركة خزينة اختبار',account:{name:'الخزينة الرئيسية'},category:{name:'إيرادات التوصيل'},created_at:stamp}],
  maintenance_invoices:[{id:uuid(502),invoice_number:'INV-0001',invoice_date:today,supplier:'مورد قطع الغيار',attachment_url:'',created_at:stamp,maintenance_invoice_items:[{id:uuid(503),item_name:parts[0].name_ar,quantity:12,unit_cost:45}]}],
  external_deductions:[{id:uuid(1701),employee_id:employees[0].id,type:'fine',amount:150,incident_date:today,apply_month:month,approval_status:'pending',payment_status:'unpaid',payroll_note:'مخالفة اختبار',note:'للفحص فقط',violation_number:'FIXTURE-1',violation_city:'الرياض',violation_description:'وصف طويل لمخالفة اختبارية',violation_plate_number:vehicles[0].plate_number,employees:employees[0],created_at:stamp}],
  employee_wallet_balances:employees.map(e=>({employee_id:e.id,employee_name:e.name,employee_status:'active',balance:1000,settled_balance:1000,reserved_balance:200,available_balance:800,posted_balance:1000,pending_requests_total:200})),
  employee_tiers:[{id:uuid(1801),employee_id:employees[0].id,app_id:apps[0].id,sim_number:'0500000000',package_type:'مكالمات وبيانات',renewal_date:'2026-10-20',delivery_status:'delivered',app_ids:[apps[0].id],tier_number:1,tier_name:'المستوى الأول',status:'active',min_orders:0,max_orders:400,rate_per_order:5,effective_date:today,created_at:stamp}],
  audit_log:[{id:uuid(1901),user_id:'a1111111-1111-4111-8111-111111111111',action:'CREATE',table_name:'employees',record_id:employees[0].id,old_data:null,new_data:{name:employees[0].name},created_at:stamp}],
};
const alerts={employees,vehicles,commercial_records:tables.commercial_records,platform_accounts:[],rental_vehicles:[],alerts:[]};
const dashboard={monthYear:month,effectiveEndDate:today,leaderboardDate:today,summary:{monthYear:month,totalOrders:117,activeRiders:3,totalRiders:3,avgOrdersPerRider:39},monthComparison:{current_orders:117,previous_orders:100,current_active_days:3,previous_active_days:3},weekComparison:{current_orders:117,previous_orders:100},targets:{totalTargetOrders:400,targetAchievementPct:29.25},performanceDistribution:{excellent:1,good:1,average:1,weak:0},appComparison:[{appId:apps[0].id,appName:apps[0].name,brandColor:'#2156bd',textColor:'#ffffff',totalOrders:117,riderCount:3,targetOrders:400}],riderLeaderboard:employees.map((e,i)=>({employeeId:e.id,employeeName:e.name,city:e.city,totalOrders:40+i,activeDays:3,avgOrdersPerDay:13,consistencyRatio:1,growthPct:10,targetAchievementPct:30,rankPosition:i+1})),dailyTrend:[{date:today,orders:117}],monthlyTrend:[],alerts:[]};
export function fixtureResponse(requestedPath,single,profile){
 const u=new URL(requestedPath,'http://fixture.invalid'),name=u.pathname.split('/').at(-1);
 if(name==='profiles')return single?profile:[profile];
 if(name==='is_active_user')return true;if(name==='get_my_role')return 'admin';
 if(name==='alerts_page_data_rpc')return alerts;if(name==='alerts_summary_rpc')return {unresolved_count:9,urgent_count:3};
 if(name==='performance_dashboard_rpc')return dashboard;
 if(name==='get_company_branding')return {company_name:'مؤسسة وصلة للفحص',logo_url:null};
 if(u.pathname.includes('/rpc/'))return null;
 let rows=structuredClone(tables[name]??[]);
 for(const [key,condition] of u.searchParams){if(['select','order','offset','limit','or'].includes(key))continue;const [op,...v]=condition.split('.'),value=v.join('.');if(op==='eq')rows=rows.filter(r=>String(r[key])===value);if(op==='gte')rows=rows.filter(r=>r[key]==null||String(r[key])>=value);if(op==='lte')rows=rows.filter(r=>r[key]==null||String(r[key])<=value);}
 const start=Number(u.searchParams.get('offset')??0),limit=Number(u.searchParams.get('limit')??rows.length);rows=rows.slice(start,start+limit);
 return single?(rows[0]??null):rows;
}
export function fixtureAction(path,payload,profile){
 if(path==='/api/salary-engine')return employees.map(e=>({employee_id:e.id,total_orders:40,base_salary:2000,external_deduction:0,advance_deduction:100,net_salary:2100,platform_breakdown:[{app_id:apps[0].id,app_name:apps[0].name,work_type:'orders',orders_count:40,earnings:200}]}));
 if(path!=='/api/telegram')return [];
 const action=payload.action;
 if(action==='get_settings')return {bot_token_configured:false,admin_group_id:null,rider_message_template:'مرحبًا {EMPLOYEE_NAME}\nطلبات اليوم {DAILY_ORDERS}\nطلبات الشهر {MONTH_TOTAL}\nالمستهدف {TARGET}\nالمتبقي {REMAINING}\n{DATE}',enabled:false};
 if(action==='get_telegram_dashboard_stats')return {bot_enabled:false,bot_configured:false,admin_group_configured:false,total_active_employees:3,linked_telegram_employees:0,pending_rider_requests:0,monthly_notifications_sent:0};
 if(action==='get_bot_roles')return {multi_bot_columns_available:true,service_enabled:false,roles:['rider','operations','executive'].map(role=>({role,configured:false,status:'not_configured',missing_requirements:['bot_token'],token_source:null,legacy_combined_surfaces:false,can_save_token:true,token_managed_by_env:false})),operations_group:{configured:false,inherits_legacy_admin_group:false},group_language:{configured_mode:null,effective_mode:'bilingual',default_mode:'bilingual',available_modes:['ar','en','bilingual']},executive:{actor_mapping_configured:false}};
 if(action==='get_rider_requests'||action==='campaign_list')return [];
 if(action==='get_audience')return {linked:0,eligible:0,used:0,used_last_30_days:0,rows:[]};
 if(action==='actor_mapping_list'||action==='actor_candidate_list')return {rows:[]};
 if(action==='alert_config_get')return {is_enabled:false,thresholds:[30,15,7],updated_at:stamp};
 if(action==='delivery_history')return {rows:[],page:1,page_size:25,total:0};
 if(action==='salary_slip_payroll_status')return {rows:[]};
 return {rows:[],success:true};
}
