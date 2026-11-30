from PIL import Image,ImageDraw,ImageFont
from pathlib import Path
P=Path(__file__).parent/'assets';P.mkdir(exist_ok=True)
FONT='/System/Library/Fonts/Supplemental/Times New Roman.ttf'
BOLD='/System/Library/Fonts/Supplemental/Times New Roman Bold.ttf'
def font(n,b=False):return ImageFont.truetype(BOLD if b else FONT,n)
def text(d,xy,s,size=43,b=False,fill='black',anchor='mm'):
 d.multiline_text(xy,s,font=font(size,b),fill=fill,anchor=anchor,align='center',spacing=9)
def box(d,r,title,body):
 d.rounded_rectangle(r,radius=8,fill='white',outline='black',width=3)
 x=(r[0]+r[2])/2;text(d,(x,r[1]+57),title,45,True)
 text(d,(x,(r[1]+r[3])/2+30),body,39)
def arrow(d,a,b):
 d.line([a,b],fill='black',width=4)
 import math
 ang=math.atan2(b[1]-a[1],b[0]-a[0]);L=17
 d.polygon([b,(b[0]-L*math.cos(ang-.5),b[1]-L*math.sin(ang-.5)),(b[0]-L*math.cos(ang+.5),b[1]-L*math.sin(ang+.5))],fill='black')
im=Image.new('RGB',(2400,1040),'white');d=ImageDraw.Draw(im)
box(d,(30,25,730,240),'Источники','Реестр · новости · сайты\nВакансии · импорт компаний')
box(d,(850,25,1550,240),'Обработка','События · идентификация\nКонтакты · профиль отправлений')
box(d,(1670,25,2370,240),'Рабочее место','Поиск · карточка · обращение\nЗадача · сделка · результат')
arrow(d,(730,132),(850,132));arrow(d,(1550,132),(1670,132))
box(d,(550,365,1850,585),'PostgreSQL','Исходные материалы и доказательства · история изменений\nКомпании · контакты · оценки · CRM · журнал операций')
for x in [380,1200,2020]:arrow(d,(x,240),(1200,365))
box(d,(30,720,730,955),'API','Авторизация · REST\nИнтерфейс · подключения')
box(d,(850,720,1550,955),'Очередь pg-boss','Расписание · повторы\nВосстановление выполнения')
box(d,(1670,720,2370,955),'Фоновые обработчики','Поиск · парсер · браузер\nОбогащение · обмен данными')
arrow(d,(1200,585),(1200,720));arrow(d,(850,838),(730,838));arrow(d,(1550,838),(1670,838))
im.save(P/'architecture.png')
im=Image.new('RGB',(2400,760),'white');d=ImageDraw.Draw(im)
labels=[('1. Обнаружение','Событие и компания\nсо ссылкой на источник'),('2. Квалификация','Груз · география\nзадача · нужная роль'),('3. Предложение','Вопрос и параметры\nдля предметного расчёта')]
for i,(a,b) in enumerate(labels):box(d,(30+i*810,25,750+i*810,265),a,b)
for i in range(2):arrow(d,(750+i*810,145),(840+i*810,145))
labels=[('6. Регулярная работа','Договор · повторные\nотправления · экономика'),('5. Пилот','Ограниченная задача\nи согласованные критерии'),('4. Расчёт','Условия услуги\nи подтверждение клиента')]
for i,(a,b) in enumerate(labels):box(d,(30+i*810,430,750+i*810,670),a,b)
arrow(d,(2190,265),(2190,430));arrow(d,(1650,550),(1560,550));arrow(d,(840,550),(750,550))
text(d,(1200,730),'Результаты работы возвращаются в оценку компаний и выбор предложений',38)
im.save(P/'sales-cycle.png')
