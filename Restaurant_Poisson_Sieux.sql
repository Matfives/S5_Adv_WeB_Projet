CREATE DATABASE  IF NOT EXISTS `restaurant` /*!40100 DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci */ /*!80016 DEFAULT ENCRYPTION='N' */;
USE `restaurant`;
-- MySQL dump 10.13  Distrib 8.0.45, for Win64 (x86_64)
--
-- Host: localhost    Database: restaurant
-- ------------------------------------------------------
-- Server version	8.0.45

/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!50503 SET NAMES utf8 */;
/*!40103 SET @OLD_TIME_ZONE=@@TIME_ZONE */;
/*!40103 SET TIME_ZONE='+00:00' */;
/*!40014 SET @OLD_UNIQUE_CHECKS=@@UNIQUE_CHECKS, UNIQUE_CHECKS=0 */;
/*!40014 SET @OLD_FOREIGN_KEY_CHECKS=@@FOREIGN_KEY_CHECKS, FOREIGN_KEY_CHECKS=0 */;
/*!40101 SET @OLD_SQL_MODE=@@SQL_MODE, SQL_MODE='NO_AUTO_VALUE_ON_ZERO' */;
/*!40111 SET @OLD_SQL_NOTES=@@SQL_NOTES, SQL_NOTES=0 */;

--
-- Table structure for table `dish`
--

DROP TABLE IF EXISTS `dish`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `dish` (
  `dish_id` int NOT NULL AUTO_INCREMENT,
  `dish_type` varchar(50) DEFAULT NULL,
  `dish_name` varchar(50) DEFAULT NULL,
  `dish_price` decimal(15,2) DEFAULT NULL,
  `dish_calories` varchar(50) DEFAULT NULL,
  `dish_ingredients` varchar(50) DEFAULT NULL,
  PRIMARY KEY (`dish_id`)
) ENGINE=InnoDB AUTO_INCREMENT=11 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `dish`
--

LOCK TABLES `dish` WRITE;
/*!40000 ALTER TABLE `dish` DISABLE KEYS */;
INSERT INTO `dish` VALUES (1,'Entree','Salade Cesar',8.50,'350','Salade, Poulet, Parmesan'),(2,'Plat','Pizza Margherita',12.00,'800','Tomate, Mozzarella, Basilic'),(3,'Plat','Sushi Mix',15.00,'600','Riz, Saumon, Thon, Avocat'),(4,'Plat','Burger Classic',10.00,'900','Pain, Boeuf, Salade, Fromage'),(5,'Dessert','Tiramisu',6.00,'450','Mascarpone, Cafe, Cacao'),(6,'Plat','Curry Poulet',13.50,'700','Poulet, Riz, Epices, Lait de coco'),(7,'Plat','Tacos Boeuf',9.00,'650','Tortilla, Boeuf, Fromage, Sauce'),(8,'Plat','Kebab',8.00,'750','Pain, Viande, Salade, Sauce blanche'),(9,'Plat','Pates Carbonara',11.00,'850','Pates, Oeuf, Lardons, Parmesan'),(10,'Plat','Saumon Grille',16.00,'500','Saumon, Citron, Legumes');
/*!40000 ALTER TABLE `dish` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `order_`
--

DROP TABLE IF EXISTS `order_`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `order_` (
  `user_id` int NOT NULL,
  `dish_id` int NOT NULL,
  `order_id` varchar(50) NOT NULL,
  `order_quantity` int NOT NULL DEFAULT '1',
  `order_finalSum` decimal(15,2) DEFAULT NULL,
  `order_date` date DEFAULT NULL,
  `order_hour` time DEFAULT NULL,
  `order_table` int DEFAULT NULL,
  `order_AdressBill` varchar(50) DEFAULT NULL,
  PRIMARY KEY (`order_id`,`user_id`,`dish_id`),
  KEY `fk_order_dish` (`dish_id`),
  KEY `fk_order_user` (`user_id`),
  CONSTRAINT `fk_order_dish` FOREIGN KEY (`dish_id`) REFERENCES `dish` (`dish_id`),
  CONSTRAINT `fk_order_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `order_`
--

LOCK TABLES `order_` WRITE;
/*!40000 ALTER TABLE `order_` DISABLE KEYS */;
INSERT INTO `order_` VALUES (13,1,'CMD-b16109cf-392f-4027-aa0f-078f709c35cb',1,8.50,'2026-12-14','20:10:34',22,'1221'),(1,2,'CMD001',1,24.00,'2024-01-10','12:30:00',5,'12 Rue de Paris'),(2,2,'CMD001',1,24.00,'2024-01-10','12:31:00',5,'12 Rue de Paris'),(4,1,'CMD002',1,22.00,'2024-01-11','13:10:00',3,'5 Avenue Rome'),(6,6,'CMD002',1,22.00,'2024-01-11','13:00:00',3,'5 Avenue Rome'),(8,8,'CMD003',1,19.00,'2024-01-12','19:41:00',7,'9 Rue Ankara'),(10,9,'CMD003',1,19.00,'2024-01-12','19:45:00',7,'9 Rue Ankara'),(1,5,'CMD004',1,21.00,'2024-01-13','20:15:00',2,'12 Rue de Paris'),(2,3,'CMD004',1,21.00,'2024-01-13','20:16:00',2,'12 Rue de Paris'),(6,7,'CMD005',1,25.00,'2024-01-14','21:00:00',8,'15 Rue Delhi'),(8,10,'CMD005',1,25.00,'2024-01-14','21:10:00',8,'15 Rue Delhi');
/*!40000 ALTER TABLE `order_` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `restaurants`
--

DROP TABLE IF EXISTS `restaurants`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `restaurants` (
  `rest_id` int NOT NULL AUTO_INCREMENT,
  `rest_name` varchar(50) DEFAULT NULL,
  `rest_adress` varchar(50) DEFAULT NULL,
  `rest_size` varchar(50) DEFAULT NULL,
  `rest_phone` int DEFAULT NULL,
  `rest_hours` varchar(50) DEFAULT NULL,
  PRIMARY KEY (`rest_id`)
) ENGINE=InnoDB AUTO_INCREMENT=13 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `restaurants`
--

LOCK TABLES `restaurants` WRITE;
/*!40000 ALTER TABLE `restaurants` DISABLE KEYS */;
INSERT INTO `restaurants` VALUES (2,'Pizza Roma','5 Avenue Rome','Moyen',145236988,'10:00-22:00'),(3,'Sushi World','8 Rue Tokyo','Petit',145236989,'11:00-21:00'),(4,'Burger House','20 Rue Chicago','Moyen',145236990,'10:00-23:00'),(5,'Le Petit Bistro','3 Rue Lyon','Petit',145236991,'08:00-20:00'),(6,'Curry Palace','15 Rue Delhi','Grand',145236992,'11:00-22:00'),(7,'Taco Fiesta','7 Rue Mexico','Moyen',145236993,'10:00-23:00'),(8,'Kebab Express','9 Rue Ankara','Petit',145236994,'11:00-02:00'),(9,'Pasta Amore','4 Rue Milan','Moyen',145236995,'09:00-22:00'),(10,'Ocean Grill','18 Rue Marseille','Grand',145236996,'10:00-23:00'),(11,'test','aaaaaaaa','Grand',769752175,'09:00-23:00'),(12,'El popo','2 rue georges milandy, 92360 Meudon','Petit',769752175,'09:00-23:00');
/*!40000 ALTER TABLE `restaurants` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `serve`
--

DROP TABLE IF EXISTS `serve`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `serve` (
  `user_id` int NOT NULL,
  `user_id_1` int NOT NULL,
  PRIMARY KEY (`user_id`,`user_id_1`),
  KEY `fk_serve_client` (`user_id_1`),
  CONSTRAINT `fk_serve_client` FOREIGN KEY (`user_id_1`) REFERENCES `users` (`user_id`),
  CONSTRAINT `fk_serve_livreur` FOREIGN KEY (`user_id`) REFERENCES `users` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `serve`
--

LOCK TABLES `serve` WRITE;
/*!40000 ALTER TABLE `serve` DISABLE KEYS */;
INSERT INTO `serve` VALUES (9,1),(3,2),(3,4),(5,4),(5,6),(9,6),(3,8),(5,8),(7,8),(7,10);
/*!40000 ALTER TABLE `serve` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `users`
--

DROP TABLE IF EXISTS `users`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `users` (
  `user_id` int NOT NULL AUTO_INCREMENT,
  `user_name` varchar(50) NOT NULL,
  `user_email` varchar(100) DEFAULT NULL,
  `user_password_hash` varchar(255) DEFAULT NULL,
  `user_type` varchar(50) NOT NULL DEFAULT 'customer',
  `user_phone` varchar(50) DEFAULT NULL,
  `user_birthdate` varchar(50) DEFAULT NULL,
  `user_city` varchar(50) DEFAULT NULL,
  `rest_id` int DEFAULT NULL,
  PRIMARY KEY (`user_id`),
  UNIQUE KEY `user_email` (`user_email`),
  KEY `fk_users_restaurant` (`rest_id`),
  CONSTRAINT `fk_users_restaurant` FOREIGN KEY (`rest_id`) REFERENCES `restaurants` (`rest_id`) ON DELETE SET NULL
) ENGINE=InnoDB AUTO_INCREMENT=14 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `users`
--

LOCK TABLES `users` WRITE;
/*!40000 ALTER TABLE `users` DISABLE KEYS */;
INSERT INTO `users` VALUES (1,'Jean Dupont',NULL,NULL,'Client','0601020304','1990-05-12','Paris',NULL),(2,'Marie Curie',NULL,NULL,'Client','0601020305','1985-03-21','Lyon',2),(3,'Ali Ben',NULL,NULL,'Livreur','0601020306','1995-07-09','Marseille',3),(4,'Sophie Martin',NULL,NULL,'Client','0601020307','1992-11-30','Paris',4),(5,'Karim Said',NULL,NULL,'Livreur','0601020308','1998-01-15','Toulouse',5),(6,'Emma Bernard',NULL,NULL,'Client','0601020309','1988-09-25','Nice',6),(7,'Lucas Petit',NULL,NULL,'Livreur','0601020310','1996-02-18','Nantes',7),(8,'Chloe Robert',NULL,NULL,'Client','0601020311','1993-06-05','Lille',8),(9,'Yassine Amar',NULL,NULL,'Livreur','0601020312','1994-12-01','Bordeaux',9),(10,'Julie Moreau',NULL,NULL,'Client','0601020313','1991-04-17','Strasbourg',10),(11,'MATHIS','admin@matking.fr','$2b$12$IZwDbi9H1SJK3KITsU4FzuUANzUVZg0PBNVQagaCaQEcorx4tCwyS','administrator',NULL,NULL,NULL,NULL),(13,'POISSON MATHIS','mathpoisson05@gmail.com','$2b$12$9r4EtiLfLYAXoigQ7E2...JG7ktP4YDyzRhcD5JSJeuKjVrXpJKYG','customer','+33769752175',NULL,'Meudon',NULL);
/*!40000 ALTER TABLE `users` ENABLE KEYS */;
UNLOCK TABLES;
/*!40103 SET TIME_ZONE=@OLD_TIME_ZONE */;

/*!40101 SET SQL_MODE=@OLD_SQL_MODE */;
/*!40014 SET FOREIGN_KEY_CHECKS=@OLD_FOREIGN_KEY_CHECKS */;
/*!40014 SET UNIQUE_CHECKS=@OLD_UNIQUE_CHECKS */;
/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
/*!40111 SET SQL_NOTES=@OLD_SQL_NOTES */;

-- Dump completed on 2026-12-16 20:32:13
